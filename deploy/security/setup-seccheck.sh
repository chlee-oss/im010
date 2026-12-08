#!/usr/bin/env bash
# im010 보안 점검 설치 (Rocky Linux 9) — 여러 번 실행해도 된다
#   사용: sudo bash setup-seccheck.sh
# 1) /opt/im010-sec/im010-seccheck.sh (root 700)
# 2) /etc/im010-sec/seccheck.env (root 600) — 없을 때만: 카카오워크 봇 App Key 를 묻고(화면에 안 보임), 알림 받을 사람 이메일로 봇 채팅방을 만든다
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
    read -r -s -p "카카오워크 봇 App Key (화면에 표시되지 않음): " key; echo
    [[ -n $key ]] || { echo "App Key 가 비었습니다" >&2; exit 1; }
    umask 077
    awk -v k="$key" '/^KAKAOWORK_APP_KEY=/{print "KAKAOWORK_APP_KEY=" k; next} {print}' "$SRC/seccheck.env.example" > "$CONF"
    chmod 600 "$CONF"
    unset key
    read -r -p "알림 받을 사람 카카오워크 이메일 (쉼표로 구분): " emails
    "$BIN" kakaowork-room "$emails"
else
    echo "   있음 — 그대로 둠 (방을 새로 만들려면: sudo $BIN kakaowork-room 이메일,이메일)"
fi

echo "== 3. systemd 타이머"
for u in im010-seccheck.service im010-seccheck.timer im010-seccheck-daily.service im010-seccheck-daily.timer; do
    install -o root -g root -m 644 "$SRC/$u" "/etc/systemd/system/$u"
done
restorecon /etc/systemd/system/im010-seccheck* 2>/dev/null || true
systemctl daemon-reload

echo "== 4. 기준선 · 시험 발송 · 시작"
if [[ -d /var/lib/im010-sec/baseline ]]; then
    echo "   기준선 있음 — 그대로 둠 (다시 잡으려면: sudo $BIN baseline \"사유\")"
else
    "$BIN" baseline "설치"
fi
"$BIN" test
systemctl enable --now im010-seccheck.timer im010-seccheck-daily.timer
systemctl list-timers 'im010-seccheck*' --no-pager
echo
echo "== 지금 기준선과 다른 점"
"$BIN" status
echo
echo "완료 — 로그: journalctl -u im010-seccheck -n 50 · 즉시 점검: sudo systemctl start im010-seccheck"
