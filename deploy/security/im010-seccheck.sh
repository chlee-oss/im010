#!/usr/bin/env bash
# im010 운영 서버 보안 점검 — 설치: deploy/security/setup-seccheck.sh · 설명: deploy/security/README.md
#
#   im010-seccheck.sh check                 10분마다 (im010-seccheck.timer): 기준선과 비교 → 이상이면 카카오워크 알림
#   im010-seccheck.sh daily                 매일 09:00 (im010-seccheck-daily.timer): 특수 권한 파일 · 보안 업데이트 · 임시 허용 규칙 + "정상 동작 중" 알림
#   im010-seccheck.sh status                지금 기준선과 다른 점을 화면에만 출력 (발송 안 함)
#   im010-seccheck.sh baseline [사유] [항목...]   지금 상태를 정상(기준선)으로 저장하고 알림. 항목을 주지 않으면 전부
#   im010-seccheck.sh test                  카카오워크 시험 발송
#   im010-seccheck.sh channels              백오피스 카카오워크 알림 채널 목록 (설정의 KAKAOWORK_CHANNEL_ID 고를 때)
#
# 기준선 항목: ports(수신 포트) · exe(오래 도는 실행 파일) · outbound(밖으로 나가는 연결 종류) · users · accounts(계정 · sudo · SSH 키 파일)
#             firewall(iptables) · config(sshd · nginx · zabbix · rsyslog · SELinux 설정 등) · cron · units(systemd)
# 기준선 없이 매번 보는 것: SELinux · 주요 서비스 · 수상한 실행 위치 · /etc/ld.so.preload · SSH 로그인 · 디스크
#
# 알림: 백오피스 [관리자관리 › 알림 채널]에 등록된 카카오워크 채널(봇 App Key · 채팅방)로 직접 보낸다.
#       봇 키 · 방 ID 는 매번 DB(notify_channel)에서 읽고, 읽은 값을 설정 파일에 보관해 DB · 앱이 멈춰도 마지막 값으로 보낸다.
#       등급 2 긴급 · 1 경고. 같은 내용은 REALERT_MIN(기본 60분)마다 한 번만 다시 보낸다. 이상이 사라지면 "해소" 알림 한 번.
set -uo pipefail
umask 077
export LC_ALL=C

CONF=${IM010_SEC_CONF:-/etc/im010-sec/seccheck.env}
STATE=${IM010_SEC_STATE:-/var/lib/im010-sec}          # root 전용: 기준선 · 현재값 · 발송 기록 · journal 커서
# shellcheck disable=SC1090
[[ -f $CONF ]] && . "$CONF"
: "${KAKAOWORK_CHANNEL_ID:=}"          # 백오피스 알림 채널 ID (notify_channel.id, 종류 KAKAOWORK)
: "${KAKAOWORK_APP_KEY:=}"             # ↓ 마지막으로 DB 에서 읽은 값 (자동으로 채움)
: "${KAKAOWORK_CONVERSATION_ID:=}"
: "${HOST_LABEL:=im010 운영 211.119.128.187}"
: "${SSH_ALLOW:=61.111.2.99 61.111.2.100 58.120.97.201}"      # SSH 로그인 정상 출처 (그 밖은 긴급)
: "${SSH_FAIL_WARN:=10}"                                       # 10분 안 로그인 실패 이 횟수 이상이면 경고
: "${DISK_WARN_PCT:=90}"
: "${REALERT_MIN:=60}"
: "${SERVICES:=nginx postgresql-17 im010-api im010-admin im010-batch sshd auditd rsyslog zabbix-agent2 iptables}"
# 오래 돌아도 정상인 것: 주기 작업 · SSH 접속마다 생기는 프로세스(OpenSSH 9.8+ sshd-session · sshd-auth — 접속은 SSH 로그인 점검이 본다)
: "${EXE_IGNORE:=(/usr/bin/dnf|dnf-automatic|/usr/bin/certbot|/opt/im010/prerender/|/usr/libexec/platform-python .*/dnf|/usr/libexec/openssh/sshd-(session|auth))}"

CATEGORIES="ports exe outbound users accounts firewall config cron units"
KW_API=https://api.kakaowork.com/v1

declare -a F_LEVEL=() F_MSG=()
add() { F_LEVEL+=("$1"); F_MSG+=("$2"); }

ts() { date '+%Y-%m-%d %H:%M'; }
strip_hash() { sed -E 's/^[0-9a-f]{64}  //'; }

# ---------- 현재 상태 수집 (정렬된 줄) ----------

snap_ports() {
    { ss -H -tlnp | awk '{print "tcp", $4, $NF}'; ss -H -ulnp | awk '{print "udp", $4, $NF}'; } |
        sed -E 's/users:\(\("([^"]+)".*/\1/' |
        awk '{ if ($1 == "udp" && $3 == "rsyslogd") sub(/:[0-9]+$/, ":*", $2); print }' | sort -u
}

# 60초 넘게 돈 프로세스의 실행 파일 (인터프리터면 + 스크립트 경로). 점검 자신 · 잠깐 도는 명령은 빠진다
# 터미널(pts · tty)에 붙은 프로세스 = 접속한 사람의 대화형 셸 · 명령은 뺀다 (누가 들어왔는지는 SSH 로그인 점검이 본다).
# 터미널 없이 도는 셸(리버스 셸 등)은 그대로 잡힌다
proc_keys() {
    ps -eo pid=,etimes=,tty= | while read -r pid age tty; do
        (( age >= 60 )) || continue
        [[ $tty == '?' ]] || continue
        exe=$(readlink "/proc/$pid/exe" 2>/dev/null) || continue
        case $exe in
            */python*|*/node|*/perl*|*/bash|*/sh|*/ruby*|*/php*)
                arg=$(tr '\0' '\n' < "/proc/$pid/cmdline" 2>/dev/null | sed -n '2p')
                [[ $arg == /* ]] && exe="$exe $arg" ;;
        esac
        printf '%s\n' "$exe"
    done
}

snap_exe() { proc_keys | grep -Ev "$EXE_IGNORE" | sort -u; }

snap_outbound() {
    local listen
    listen=$(ss -H -tln | awk '{n=split($4,a,":"); print a[n]}' | sort -u | tr '\n' ' ')
    ss -H -tnp state established | awk -v L=" $listen " '
        { n=split($3,l,":"); lp=l[n]; m=split($4,r,":"); rp=r[m]; peer=$4
          if (index(L, " " lp " ")) next                     # 들어온 연결
          if (peer ~ /^(127\.|\[::1\]|\[::ffff:127\.)/) next  # 서버 안
          p=$NF; sub(/^users:\(\("/, "", p); sub(/".*/, "", p)
          print p, "->", rp }' | sort -u
}

snap_users() { awk -F: '{print $1, $3, $4, $7}' /etc/passwd | sort; awk -F: '$1=="wheel"{print "wheel:", $4}' /etc/group; }

snap_accounts() {
    local f
    for f in /etc/passwd /etc/group /etc/shadow /etc/gshadow /etc/sudoers /etc/sudoers.d/* \
             /root/.ssh/authorized_keys /home/*/.ssh/authorized_keys /var/lib/pgsql/.ssh/authorized_keys; do
        [[ -f $f ]] && sha256sum "$f"
    done | sort -k2
}

snap_firewall() { iptables-save -t filter 2>/dev/null | grep -Ev '^(#|COMMIT|\*filter)' | sed -E 's/ \[[0-9]+:[0-9]+\]$//'; }

snap_config() {
    local f
    for f in /etc/ssh/sshd_config /etc/ssh/sshd_config.d/* /etc/nginx/nginx.conf /etc/nginx/conf.d/* \
             /etc/zabbix/zabbix_agent2.conf /etc/zabbix/zabbix_agent2.d/*.conf /etc/rsyslog.conf /etc/rsyslog.d/* \
             /etc/selinux/config /etc/hosts /etc/resolv.conf /etc/sysconfig/iptables /etc/pam.d/sshd /etc/pam.d/su \
             /etc/im010/*.env /etc/systemd/system/im010-*.service; do
        [[ -f $f ]] && sha256sum "$f"
    done | sort -k2
}

snap_cron() {
    local f
    for f in /etc/crontab /etc/cron.d/* /etc/cron.hourly/* /etc/cron.daily/* /etc/cron.weekly/* /etc/cron.monthly/* \
             /var/spool/cron/* /etc/anacrontab /etc/at.allow /var/spool/at/*; do
        [[ -f $f ]] && sha256sum "$f"
    done | sort -k2
}

snap_units() {
    systemctl list-unit-files --type=service,timer,socket --state=enabled --no-legend 2>/dev/null | awk '{print "enabled", $1}'
    find /etc/systemd/system /usr/local/lib/systemd -type f \( -name '*.service' -o -name '*.timer' -o -name '*.socket' -o -name '*.conf' \) \
        -exec sha256sum {} + 2>/dev/null
} 2>/dev/null

snap_setuid() { find / -xdev \( -perm -4000 -o -perm -2000 \) -type f 2>/dev/null | sort; }

take_snapshot() {   # $1 = 저장 폴더, 나머지 = 항목
    local dir=$1 c; shift
    mkdir -p "$dir"
    for c in "$@"; do "snap_$c" > "$dir/$c.txt" 2>/dev/null || true; done
}

# ---------- 기준선과 비교 ----------

level_for() {   # 항목 · 추가(+)/삭제(-) → 등급
    case "$1:$2" in
        ports:+|accounts:*|users:*|firewall:*|cron:*|setuid:+) echo 2 ;;
        *) echo 1 ;;
    esac
}

label_for() {
    case $1 in
        ports) echo "수신 포트" ;; exe) echo "실행 중 프로그램" ;; outbound) echo "외부로 나가는 연결" ;;
        users) echo "계정 목록" ;; accounts) echo "계정 · sudo · SSH 키 파일" ;; firewall) echo "방화벽(iptables)" ;;
        config) echo "보안 설정 파일" ;; cron) echo "예약 작업(cron)" ;; units) echo "systemd 서비스" ;; setuid) echo "특수 권한 파일" ;;
        *) echo "$1" ;;
    esac
}

compare() {   # $1 = 항목, $2 = 현재 파일, $3 = 기준선 파일
    local c=$1 cur=$2 base=$3 added removed
    [[ -f $base ]] || { add 1 "$(label_for "$c"): 기준선 없음 — im010-seccheck.sh baseline 필요"; return; }
    # 줄 단위 비교 (방화벽은 순서도 의미가 있어 정렬하지 않으므로 comm 대신 grep -Fx). 지문 줄은 경로만 보여 준다
    added=$(grep -Fxv -f "$base" "$cur" | strip_hash | head -8)
    removed=$(grep -Fxv -f "$cur" "$base" | strip_hash | head -8)
    # 실행 중 프로그램 · 외부 연결은 원래 생겼다 없어진다 — 사라진 것은 알리지 않는다 (멈춘 서비스는 서비스 점검이 긴급으로 잡는다)
    [[ $c == exe || $c == outbound ]] && removed=
    [[ -n $added ]] && add "$(level_for "$c" +)" "$(label_for "$c") — 새로 생김/바뀜:"$'\n'"$(sed 's/^/  + /' <<< "$added")"
    [[ -n $removed ]] && add "$(level_for "$c" -)" "$(label_for "$c") — 사라짐/바뀌기 전:"$'\n'"$(sed 's/^/  - /' <<< "$removed")"
    if [[ -z $added && -z $removed ]] && ! cmp -s "$base" "$cur"; then
        add "$(level_for "$c" +)" "$(label_for "$c") — 내용은 같고 순서가 바뀜"
    fi
}

# ---------- 기준선 없이 매번 보는 것 ----------

live_checks() {
    local s pid exe line
    [[ $(getenforce 2>/dev/null) == Enforcing ]] || add 2 "SELinux 가 Enforcing 이 아님: $(getenforce 2>/dev/null)"
    for s in $SERVICES; do
        systemctl is-active --quiet "$s" || add 2 "서비스 중지: $s ($(systemctl is-active "$s" 2>/dev/null))"
    done
    [[ -s /etc/ld.so.preload ]] && add 2 "/etc/ld.so.preload 에 내용이 있음 (루트킷 의심): $(head -c 200 /etc/ld.so.preload)"
    for pid in $(ps -eo pid=); do
        exe=$(readlink "/proc/$pid/exe" 2>/dev/null) || continue
        case $exe in
            /tmp/*|/var/tmp/*|/dev/shm/*|/home/*|/run/user/*|/root/*)
                add 2 "수상한 위치에서 실행 중: pid $pid $exe ($(ps -o user= -p "$pid"))" ;;
            *' (deleted)')
                if [[ $exe == /usr/* ]]; then add 1 "지워진 실행 파일로 도는 프로세스 (업데이트 뒤 재시작 필요?): pid $pid $exe"
                else add 2 "지워진 실행 파일로 도는 프로세스: pid $pid $exe ($(ps -o user= -p "$pid"))"; fi ;;
        esac
    done
    while read -r line; do
        local pct=${line%% *} mnt=${line#* }
        (( ${pct%\%} >= DISK_WARN_PCT )) && add 1 "디스크 사용 $pct: $mnt"
    done < <(df -P -x tmpfs -x devtmpfs | awk 'NR>1{print $5, $6}')
    ssh_logins
}

ssh_logins() {
    local cursor=$STATE/sshd.cursor log ip user method fails
    if [[ -n ${PEEK:-} ]]; then          # status: 커서를 옮기지 않고 최근 10분만 본다
        log=$(journalctl -u sshd --since "-10min" -o cat 2>/dev/null)
    elif [[ -f $cursor ]]; then
        log=$(journalctl -u sshd --cursor-file="$cursor" -o cat 2>/dev/null)
    else
        log=$(journalctl -u sshd --since "-11min" --cursor-file="$cursor" -o cat 2>/dev/null)
    fi
    while read -r method user ip; do
        [[ -n $ip ]] || continue
        [[ $user == root ]] && add 2 "root 로 SSH 직접 로그인: $ip ($method)"
        [[ " $SSH_ALLOW " == *" $ip "* ]] || add 2 "허용 IP 가 아닌 곳에서 SSH 로그인 성공: $user ← $ip ($method)"
    done < <(sed -nE 's/^Accepted ([a-z-]+) for ([^ ]+) from ([0-9a-fA-F.:]+) .*/\1 \2 \3/p' <<< "$log")
    fails=$(grep -cE 'Failed password|Invalid user|authentication failure' <<< "$log")
    if (( fails >= SSH_FAIL_WARN )); then
        add 1 "SSH 로그인 실패 ${fails}회 (10분): $(grep -oE 'from [0-9a-fA-F.:]+' <<< "$log" | sort | uniq -c | sort -rn | head -3 | awk '{print $3 "×" $1}' | tr '\n' ' ')"
    fi
}

# ---------- 알림 ----------

kw_call() {   # $1 = 경로, $2 = JSON 본문(없으면 GET) → 응답 JSON. App Key 는 명령줄에 남지 않게 curl 설정으로 넘긴다
    [[ -n $KAKAOWORK_APP_KEY ]] || { echo "카카오워크 App Key 없음 ($CONF)" >&2; return 1; }
    local res
    if [[ -n ${2:-} ]]; then
        res=$(printf 'header = "Authorization: Bearer %s"\nheader = "Content-Type: application/json; charset=utf-8"\n' "$KAKAOWORK_APP_KEY" |
              curl -sS -m 15 -K - --data-binary "$2" "$KW_API/$1") || return 1
    else
        res=$(printf 'header = "Authorization: Bearer %s"\n' "$KAKAOWORK_APP_KEY" | curl -sS -m 15 -K - "$KW_API/$1") || return 1
    fi
    if [[ $(jq -r '.success // false' <<< "$res" 2>/dev/null) != true ]]; then
        echo "카카오워크 실패 $1: $(jq -c '.error // .' <<< "$res" 2>/dev/null | head -c 300)" >&2
        return 1
    fi
    printf '%s' "$res"
}

db_q() { (cd /tmp && runuser -u postgres -- psql -X -q -tA -F $'\t' -d im010 -c "$1") 2>/dev/null; }

# 백오피스 카카오워크 채널의 봇 키 · 방 ID 를 DB 에서 읽는다 (보낼 때 한 번). 실패하면 설정 파일의 마지막 값을 그대로 쓴다.
# 채널을 백오피스에서 꺼도(사용 안 함) 보안 알림은 계속 보낸다 — 조용히 멈추지 않게
CHANNEL_LOADED=
load_channel() {
    [[ -n $CHANNEL_LOADED ]] && return 0
    CHANNEL_LOADED=1
    [[ $KAKAOWORK_CHANNEL_ID =~ ^[0-9]+$ ]] || return 0
    local row key conv
    row=$(db_q "SELECT webhook_url, coalesce(conversation_id, '') FROM notify_channel WHERE id = $KAKAOWORK_CHANNEL_ID AND kind = 'KAKAOWORK'")
    IFS=$'\t' read -r key conv <<< "$row"
    if [[ -z $key || -z $conv ]]; then
        echo "백오피스 채널 $KAKAOWORK_CHANNEL_ID 를 읽지 못해 마지막으로 보관한 값으로 보냅니다" >&2
        return 0
    fi
    if [[ $key != "$KAKAOWORK_APP_KEY" || $conv != "$KAKAOWORK_CONVERSATION_ID" ]]; then
        KAKAOWORK_APP_KEY=$key KAKAOWORK_CONVERSATION_ID=$conv
        [[ -f $CONF ]] && awk -v k="$key" -v c="$conv" '
            /^KAKAOWORK_APP_KEY=/ {print "KAKAOWORK_APP_KEY=" k; next}
            /^KAKAOWORK_CONVERSATION_ID=/ {print "KAKAOWORK_CONVERSATION_ID=" c; next} {print}' "$CONF" > "$CONF.tmp" &&
            chmod 600 "$CONF.tmp" && mv "$CONF.tmp" "$CONF"
    fi
}

kw_send() {
    load_channel
    [[ -n $KAKAOWORK_CONVERSATION_ID ]] || { echo "카카오워크 방 ID 없음 ($CONF)" >&2; return 1; }
    local text=${1:0:9900}
    kw_call messages.send "$(jq -n --arg c "$KAKAOWORK_CONVERSATION_ID" --arg t "$text" '{conversation_id:$c, text:$t, is_markdown:true}')" >/dev/null
}

save_status() {   # $1 = 등급(0·1·2), $2 = 요약 — 마지막 점검 결과 (일일 알림 · status 에서 본다)
    printf '%s\n%s\n' "$1" "${2:0:250}" > "$STATE/status"
}

report() {   # 이번 점검 결과 → 상태 저장 · 알림 (새 것 + REALERT_MIN 지난 것만)
    local i max=0 key due=() lines=() sent_dir=$STATE/sent last summary
    mkdir -p "$sent_dir"
    for i in "${!F_MSG[@]}"; do (( F_LEVEL[i] > max )) && max=${F_LEVEL[i]}; done
    last=$(cat "$STATE/last_level" 2>/dev/null || echo 0)

    if (( ${#F_MSG[@]} == 0 )); then
        save_status 0 "정상 $(ts)"
        if (( last > 0 )); then
            kw_send "**✅ [im010 보안 점검] 이상 해소** — $HOST_LABEL"$'\n'"$(ts) 점검에서 기준선과 다른 점이 없습니다." && echo 0 > "$STATE/last_level"
        fi
        find "$sent_dir" -type f -delete 2>/dev/null
        return 0
    fi

    local urgent=0 warn=0
    for i in "${!F_MSG[@]}"; do
        if (( F_LEVEL[i] == 2 )); then urgent=$((urgent + 1)); else warn=$((warn + 1)); fi
        key=$(printf '%s|%s' "${F_LEVEL[i]}" "${F_MSG[i]}" | sha256sum | cut -c1-32)
        if [[ ! -f $sent_dir/$key ]] || [[ -n $(find "$sent_dir/$key" -mmin +"$REALERT_MIN" 2>/dev/null) ]]; then
            due+=("$key")
            lines+=("$( (( F_LEVEL[i] == 2 )) && echo '🚨 긴급' || echo '⚠️ 경고') ${F_MSG[i]}")
        fi
    done
    summary="긴급 $urgent · 경고 $warn — $(printf '%s' "${F_MSG[0]}" | head -1)"
    save_status "$max" "$summary"

    (( ${#lines[@]} == 0 )) && return 0
    local head="**$( (( max == 2 )) && echo '🚨' || echo '⚠️') [im010 보안 점검] 이상 징후 — 점검 요청** · $HOST_LABEL"
    local body
    body=$(printf '%s\n\n' "${lines[@]}")
    if kw_send "$head"$'\n'"$(ts) · 긴급 $urgent건 · 경고 $warn건"$'\n\n'"$body"$'\n'"확인 후 정상 변경이면 서버에서: \`sudo /opt/im010-sec/im010-seccheck.sh baseline \"사유\"\`"; then
        for key in "${due[@]}"; do : > "$sent_dir/$key"; done
        echo "$max" > "$STATE/last_level"
    fi
}

# ---------- 명령 ----------

run_checks() {
    take_snapshot "$STATE/current" $CATEGORIES
    local c
    for c in $CATEGORIES; do compare "$c" "$STATE/current/$c.txt" "$STATE/baseline/$c.txt"; done
    live_checks
}

cmd_check() { run_checks; report; }

cmd_status() {
    PEEK=1 run_checks
    local i
    (( ${#F_MSG[@]} == 0 )) && { echo "정상 — 기준선과 다른 점 없음"; return 0; }
    for i in "${!F_MSG[@]}"; do echo "[$( (( F_LEVEL[i] == 2 )) && echo 긴급 || echo 경고)] ${F_MSG[i]}"; done
}

cmd_baseline() {   # [사유] [항목...]
    local reason=${1:-수동}; shift || true
    local cats=${*:-$CATEGORIES} c changed=()
    take_snapshot "$STATE/new" $cats
    mkdir -p "$STATE/baseline"
    for c in $cats; do
        if ! cmp -s "$STATE/new/$c.txt" "$STATE/baseline/$c.txt" 2>/dev/null; then changed+=("$(label_for "$c")"); fi
        mv "$STATE/new/$c.txt" "$STATE/baseline/$c.txt"
    done
    [[ " $cats " == *" setuid "* ]] || { [[ -f $STATE/baseline/setuid.txt ]] || snap_setuid > "$STATE/baseline/setuid.txt"; }
    rm -rf "$STATE/new" "$STATE/sent"
    echo "기준선 저장: ${changed[*]:-바뀐 항목 없음}"
    (( ${#changed[@]} )) && kw_send "**ℹ️ [im010 보안 점검] 기준선 갱신** · $HOST_LABEL"$'\n'"$(ts) · 사유: $reason"$'\n'"바뀐 항목: ${changed[*]}"
    return 0
}

cmd_daily() {
    local cur=$STATE/current/setuid.txt upd tmp sshsum alerts
    run_checks                      # 10분 점검 항목 전체 + 아래 하루 한 번 항목 (상태가 일부 항목만으로 덮이지 않게)
    snap_setuid > "$cur"
    compare setuid "$cur" "$STATE/baseline/setuid.txt"
    tmp=$(iptables-save -t filter 2>/dev/null | grep -c 'TMP_ACCESS')
    (( tmp > 0 )) && add 1 "임시 허용 방화벽 규칙(TMP_ACCESS) ${tmp}개가 남아 있음: $(iptables-save -t filter | grep TMP_ACCESS | grep -oE '\-s [0-9./]+ .*--dport [0-9]+' | sed -E 's/-p tcp -m tcp //' | sort | uniq -c | awk '{print $3 ":" $NF "×" $1}' | tr '\n' ' ')"
    report
    upd=$(timeout 300 dnf -q updateinfo list --security 2>/dev/null | grep -c . || true)
    sshsum=$(journalctl -u sshd --since -24h -o cat 2>/dev/null | sed -nE 's/^Accepted [a-z-]+ for ([^ ]+) from ([0-9.]+).*/\1@\2/p' | sort | uniq -c | awk '{print $2 "×" $1}' | tr '\n' ' ')
    alerts=$(find "$STATE/sent" -type f -mtime -1 2>/dev/null | wc -l)
    kw_send "**🟢 [im010 보안 점검] 정상 동작 중** · $HOST_LABEL"$'\n'"$(ts) · 10분 점검 실행 중 · 현재 등급 $(head -1 "$STATE/status" 2>/dev/null || echo ?) (0 정상 · 1 경고 · 2 긴급)"$'\n'"- 지난 24시간 알림 ${alerts}건"$'\n'"- 보안 업데이트 대기 ${upd}건"$'\n'"- SSH 로그인(24시간): ${sshsum:-없음}"
}

cmd_channels() {   # 백오피스 카카오워크 채널 목록 (봇 키는 보여 주지 않는다)
    db_q "SELECT id, name, CASE WHEN enabled THEN '사용' ELSE '사용 안 함' END,
                 CASE WHEN coalesce(conversation_id, '') = '' THEN '채팅방 없음' ELSE '채팅방 있음' END
          FROM notify_channel WHERE kind = 'KAKAOWORK' ORDER BY id" |
        awk -F'\t' 'BEGIN{print "ID\t이름\t상태\t채팅방"} {print}'
}

main() {
    [[ $EUID -eq 0 || -n ${IM010_SEC_TEST:-} ]] || { echo "root 권한이 필요합니다: sudo $0 ${1:-check}" >&2; exit 1; }
    mkdir -p "$STATE"; chmod 700 "$STATE"
    local cmd=${1:-check}; shift || true
    case $cmd in
        check)    cmd_check ;;
        daily)    cmd_daily ;;
        status)   cmd_status ;;
        baseline) cmd_baseline "$@" ;;
        test)     kw_send "**🔔 [im010 보안 점검] 시험 발송** · $HOST_LABEL"$'\n'"$(ts) · 이 방으로 보안 점검 알림이 옵니다." && echo "발송 완료" ;;
        channels) cmd_channels ;;
        *) sed -n '2,10p' "$0"; exit 2 ;;
    esac
}

main "$@"
