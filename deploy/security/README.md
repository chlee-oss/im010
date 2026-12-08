# im010 보안 점검 (운영 서버)

10분마다 서버 상태를 **기준선(정상 상태)** 과 비교하고, 다르면 카카오워크 봇 채팅방으로 바로 알린다. 시간 제한 없이 감지 즉시 보낸다.

## 설치

```bash
sudo bash setup-seccheck.sh
```

카카오워크 봇 App Key(화면에 표시 안 됨)와 알림 받을 사람 이메일을 묻고, 봇이 "im010 보안 점검" 채팅방을 만든다.
지금 상태를 기준선으로 저장한 뒤 시험 메시지를 보내고 타이머를 켠다. 여러 번 실행해도 설정 · 기준선은 그대로 둔다.

| 위치 | 내용 |
|---|---|
| `/opt/im010-sec/im010-seccheck.sh` | 점검 스크립트 (root 700) |
| `/etc/im010-sec/seccheck.env` | App Key · 채팅방 ID · SSH 허용 IP 등 (root 600, [예시](seccheck.env.example)) |
| `/var/lib/im010-sec/` | 기준선 · 마지막 결과 · 발송 기록 · SSH journal 커서 (root 700) |
| `im010-seccheck.timer` | 10분마다 `check` |
| `im010-seccheck-daily.timer` | 매일 09:00 `daily` — 일일 항목 + "정상 동작 중" 알림 (점검이 멈췄는데 조용한 것을 정상으로 착각하지 않게) |

## 점검 항목

| 구분 | 항목 | 등급 |
|---|---|---|
| 기준선 비교 (10분) | 수신 포트(+ 연 프로그램) 새로 생김 | 긴급 |
| | 60초 넘게 도는 실행 파일 새로 생김 | 경고 |
| | 밖으로 나가는 연결 종류(프로그램 → 포트) 새로 생김 | 경고 |
| | 계정 목록 · wheel · `/etc/passwd` `shadow` `group` `sudoers` · 각 계정 SSH 키 | 긴급 |
| | 방화벽(iptables filter 규칙, 순서 포함) | 긴급 |
| | 예약 작업(cron · at) | 긴급 |
| | 보안 설정 파일 지문(sshd · nginx · zabbix agent · rsyslog · SELinux · hosts · resolv · pam · `/etc/im010/*.env` · im010 서비스 파일) | 경고 |
| | systemd 켜진 서비스 · 유닛 파일 | 경고 |
| 매번 (10분) | `/tmp` `/var/tmp` `/dev/shm` `/home` `/root` 에서 실행 중인 프로그램 · 지워진 실행 파일로 도는 프로세스 | 긴급 |
| | `/etc/ld.so.preload` 내용 있음 (루트킷 의심) | 긴급 |
| | SELinux 가 Enforcing 아님 · 주요 서비스(`SERVICES`) 중지 | 긴급 |
| | SSH 로그인 성공: root 직접 · `SSH_ALLOW` 밖 IP | 긴급 |
| | SSH 로그인 실패 10분 `SSH_FAIL_WARN`(10)회 이상 | 경고 |
| | 디스크 `DISK_WARN_PCT`(90)% 이상 | 경고 |
| 하루 한 번 (09:00) | setuid · setgid 파일 새로 생김 | 긴급 |
| | 임시 허용 방화벽 규칙(`TMP_ACCESS` 주석)이 남아 있음 | 경고 |
| | 보안 업데이트 대기 수 · 24시간 SSH 로그인 요약 | 알림 본문 |

같은 이상은 `REALERT_MIN`(60분)마다 한 번만 다시 보내고, 이상이 사라지면 "이상 해소"를 한 번 보낸다.

## 운영

```bash
sudo /opt/im010-sec/im010-seccheck.sh status                 # 지금 기준선과 다른 점 (발송 안 함)
sudo /opt/im010-sec/im010-seccheck.sh baseline "사유"          # 확인한 정상 변경을 기준선으로 (전체)
sudo /opt/im010-sec/im010-seccheck.sh baseline "사유" firewall # 한 항목만: ports exe outbound users accounts firewall config cron units setuid
sudo /opt/im010-sec/im010-seccheck.sh test                   # 시험 발송
sudo systemctl start im010-seccheck                          # 지금 한 번 점검
journalctl -u im010-seccheck -n 50                           # 실행 기록 · 발송 실패
```

- `deploy-app.sh` 는 배포가 끝나면 `units config exe` 기준선을 자동으로 다시 잡고 "기준선 갱신"을 알린다.
- nginx · sshd · 방화벽 · 계정을 손으로 바꾼 뒤에는 알림을 받고 확인한 다음 `baseline "사유"` 로 다시 잡는다.
- 알림은 앱(im010-batch)과 DB 를 거치지 않고 스크립트가 카카오워크 API 로 직접 보낸다 — 앱이 멈추거나 침해돼도 알림이 간다.
