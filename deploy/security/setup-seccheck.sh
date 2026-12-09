#!/usr/bin/env bash
# im010 보안 점검 설치 (Rocky Linux 9) — 여러 번 실행해도 된다
#   사용: sudo bash setup-seccheck.sh
# 1) /opt/im010-sec/im010-seccheck.sh (root 700)
# 2) /etc/im010-sec/seccheck.env (root 600) — 없을 때만: 백오피스 카카오워크 알림 채널을 고른다 (채널이 하나면 자동)
# 3) systemd 타이머: 10분 점검 · 매일 09:00 일일 점검과 "정상 동작 중" 알림
# 4) 지금 상태를 기준선으로 저장 → 시험 발송 → 타이머 시작
set -euo pipefail

[[ $EUID -eq 0 ]] || { echo "root 권한이 필요합니다: sudo bash $0" >&2; exit 1; }
SRC=$(cd "$(dirname "$0")" && pwd)
CONF=/etc/im010-sec/seccheck.env
BIN=/opt/im010-sec/im010-seccheck.sh

for f in im010-seccheck.sh im010-seccheck.service im010-seccheck.timer im010-seccheck-daily.service im010-seccheck-daily.timer seccheck.env.example; do
    [[ -f $SRC/$f ]] || { echo "파일이 없습니다: $SRC/$f" >&2; exit 1; }
done
for c in jq curl iptables-save journalctl; do command -v "$c" >/dev/null || { echo "$c 가 필요합니다" >&2; exit 1; }; done

echo "== 1. 점검 스크립트 → $BIN"
install -d -o root -g root -m 700 /opt/im010-sec
install -o root -g root -m 700 "$SRC/im010-seccheck.sh" "$BIN"

echo "== 2. 설정 $CONF"
install -d -o root -g root -m 700 /etc/im010-sec
if [[ ! -f $CONF ]]; then
    # 백오피스 [관리자관리 › 알림 채널]의 카카오워크 채널로 보낸다 — 채팅방이 만들어진 채널만 고를 수 있다
    echo "   백오피스 카카오워크 알림 채널:"
    "$BIN" channels | sed 's/^/     /'
    mapfile -t ids < <(cd /tmp && runuser -u postgres -- psql -X -q -tA -d im010 -c \
        "SELECT id FROM notify_channel WHERE kind = 'KAKAOWORK' AND coalesce(conversation_id, '') <> '' ORDER BY id")
    case ${#ids[@]} in
        0) echo "채팅방이 만들어진 카카오워크 채널이 없습니다 — 백오피스에서 채널 등록 · [채팅방 만들기] 후 다시 실행" >&2; exit 1 ;;
        1) ch=${ids[0]}; echo "   → 채널 $ch 사용" ;;
        *) read -r -p "보안 알림을 보낼 채널 ID: " ch
           [[ " ${ids[*]} " == *" $ch "* ]] || { echo "목록에 없는 ID 입니다: $ch" >&2; exit 1; } ;;
    esac
    umask 077
    awk -v c="$ch" '/^KAKAOWORK_CHANNEL_ID=/{print "KAKAOWORK_CHANNEL_ID=" c; next} {print}' "$SRC/seccheck.env.example" > "$CONF"
    chmod 600 "$CONF"
else
    echo "   있음 — 그대로 둠 (채널을 바꾸려면 $CONF 의 KAKAOWORK_CHANNEL_ID 수정, 목록: sudo $BIN channels)"
fi

echo "== 3. systemd 타이머"
for u in im010-seccheck.service im010-seccheck.timer im010-seccheck-daily.service im010-seccheck-daily.timer; do
    install -o root -g root -m 644 "$SRC/$u" "/etc/systemd/system/$u"
done
restorecon /etc/systemd/system/im010-seccheck* 2>/dev/null || true
systemctl daemon-reload
# 기준선보다 먼저 켜 둔다 — 이 타이머들도 "정상"에 들어가야 첫 점검에서 새로 생겼다고 잡지 않는다 (시작은 기준선 뒤)
systemctl enable im010-seccheck.timer im010-seccheck-daily.timer

echo "== 4. 기준선 · 시험 발송 · 시작"
if [[ -d /var/lib/im010-sec/baseline ]]; then
    echo "   기준선 있음 — 그대로 둠 (다시 잡으려면: sudo $BIN baseline \"사유\")"
else
    "$BIN" baseline "설치"
fi
"$BIN" test
systemctl start im010-seccheck.timer im010-seccheck-daily.timer
systemctl list-timers 'im010-seccheck*' --no-pager
echo
echo "== 지금 기준선과 다른 점"
"$BIN" status
echo
echo "완료 — 로그: journalctl -u im010-seccheck -n 50 · 즉시 점검: sudo systemctl start im010-seccheck"
