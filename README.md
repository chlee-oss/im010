# im010 — 알뜰폰 요금비교

7개 제휴 알뜰폰 요금제를 비교하고 `개통하기`로 제휴사에 연결하는 서비스.
기획 문서: [`im010_홈페이지_기획서.md`](im010_홈페이지_기획서.md) · [`im010_하위페이지_기획서.md`](im010_하위페이지_기획서.md) · [`im010_백오피스_기획서.md`](im010_백오피스_기획서.md) · 목업 [`im010_홈페이지_목업_2.html`](im010_홈페이지_목업_2.html)

## 구성

| 영역 | 기술 |
|---|---|
| 서버 OS | Rocky Linux 9.8 |
| 웹 | nginx (React 정적 파일 + `/api` · `/go` 리버스 프록시) |
| WAS | Spring Boot 4.1 (Java 21) · MyBatis 4.1 · Gradle |
| DB | PostgreSQL (마이그레이션: Flyway) |
| 프런트 | React 19 + TypeScript + Vite |

```
im010/
├─ backend/                Gradle 멀티 모듈
│  ├─ im010-core           공통: MyBatis 매퍼 · SQL · DB 마이그레이션(db/migration) · 로컬 예시 데이터(db/seed)
│  ├─ im010-api            고객용 REST API + /go 포워딩 (8080)
│  ├─ im010-admin          백오피스 API (8081) — 관리자 로그인(OTP) · 권한 · PA-01 · PR-01 · BA-01~03
│  ├─ im010-batch          수집 배치 — 제휴사 요금제 크롤링(Jsoup) · 변경 감지 · 판매 종료
│  └─ db/init-local.sql    로컬 DB 계정 · DB 생성
├─ frontend/web            고객 화면 (React) — 목업을 컴포넌트로 옮김
├─ frontend/admin          백오피스 화면 (React, PC 전용)
└─ deploy/                 nginx · systemd · 환경 변수 예시
```

## 로컬 실행 (Windows 기준)

준비물: JDK 21, Node.js 20+, PostgreSQL 16+ (로컬 서비스)

1. **로컬 DB** — 설치된 PostgreSQL 16 프로그램으로 D 드라이브에 별도 클러스터를 만들어 쓴다 (기존 5432 서비스와 별개).
   - 위치 `D:\pgdata\im010`, 포트 **5433**, localhost 전용, 한국어 정렬(ICU ko-KR)
   - 관리자(postgres) 비밀번호: `D:\pgdata\postgres-superuser.txt` (저장소에 올리지 않음)
   - 로컬 전용 계정 `im010` / `im010_local`, DB `im010`
   - PC를 다시 켜면 서버를 직접 켠다 (윈도우 서비스로 등록하지 않음). 끌 때는 `start` 대신 `stop`
     ```
     "C:\Program Files\PostgreSQL\16\bin\pg_ctl.exe" -D D:\pgdata\im010 -l D:\pgdata\im010-server.log start
     ```
   - 처음부터 다시 만들 때: `initdb -D D:\pgdata\im010 -U postgres --pwfile=D:\pgdata\postgres-superuser.txt -E UTF8 --locale-provider=icu --icu-locale=ko-KR --locale=C --auth=scram-sha-256`
     → `postgresql.conf`에 `port = 5433`, `listen_addresses = 'localhost'` 추가 → 서버 시작
     → `psql -h localhost -p 5433 -U postgres -f backend\db\init-local.sql`

2. **API 서버** — 처음 실행할 때 Flyway가 테이블과 예시 데이터를 만든다.
   ```
   cd backend
   gradlew.bat :im010-api:bootRun --args="--spring.profiles.active=local"
   ```

3. **프런트**
   ```
   cd frontend\web
   npm install
   npm run dev
   ```
   http://localhost:5173 — `/api` · `/go` 는 Vite가 8080으로 넘긴다.

4. **수집 배치 (필요할 때만)** — 로컬에서는 스케줄이 꺼져 있다. 제휴사를 지정해 한 번 수집하고 끝난다.
   ```
   cd backend
   gradlew.bat :im010-batch:bootRun --args="--spring.profiles.active=local --im010.crawl.run-now=mv,nt"
   ```
   실제 제휴사 사이트에 요청한다 (같은 사이트 요청 사이 3초). 예시 데이터 요금제는 제휴사 요금제 코드가 없어 수집하면 판매 종료로 바뀐다 —
   예시 화면을 유지하려면 별도 DB(`--spring.datasource.url=...`)로 실행한다.

5. **백오피스** — API(8081)와 화면(5174). API 서버(1번)를 먼저 한 번 실행해 테이블이 만들어져 있어야 한다.
   ```
   cd backend
   gradlew.bat :im010-admin:bootRun --args="--spring.profiles.active=local"
   ```
   ```
   cd frontend\admin
   npm install
   npm run dev
   ```
   http://localhost:5174 — 관리자가 없으면 로컬 초기 계정 `admin`이 만들어진다 (초기 비밀번호는 `backend/im010-admin/src/main/resources/application-local.yml`).
   첫 로그인 때 OTP 앱(Google Authenticator 등) 등록과 비밀번호 변경을 거친다.

테스트: `cd backend && gradlew.bat test` (DB 없이 실행되는 서비스 · 컨트롤러 · 파서 · 변경 감지 · OTP · 권한 테스트)

## 고객용 API (im010-api)

| 메서드 · 경로 | 설명 |
|---|---|
| `GET /api/partners` | 노출 중인 제휴사 · 브랜드 칩 색상 · 홈페이지 |
| `GET /api/plans?type=POSTPAID\|PREPAID&partner=` | 게시 중인 요금제, 가격순 |
| `GET /api/plans/cheapest?network=SKT\|KT\|LGU&dataGb=` | 계산기 — 후불 최저가 (`dataGb` 생략 = 무제한, 없으면 204) |
| `GET /api/plans/{id}` | S2 상세 + 비슷한 요금제(후불만) |
| `GET /api/monthly-plans` | 이달의 요금제 (제휴사 수집, 최대 7개, 배지 없음) — 2026-11 부터 고객 화면은 쓰지 않는다 (금주의 요금을 추천해요로 바뀜) |
| `GET /api/internet-products?type=SINGLE\|BUNDLE` | 인터넷 상품 |
| `GET /api/stats/summary` | 비교 가능한 요금제 수 (게시 중 후불) |
| `GET /go/{planId}?from=` | 개통하기 → 제휴사 개통 URL (302, RC-01 기록) |
| `GET /go/internet/{productId}?from=` | 인터넷 신청 → 제휴업체 신청 URL (302, RC-02 기록) |
| `GET /api/terms/{SERVICE\|PRIVACY\|…}?id=` | 약관 — 시행 중 버전 (id 로 이전 · 예정 버전), 버전 목록 |
| `GET /api/footer` | Footer 사업자 정보 · 고객센터 · 고지 |
| `GET /api/faqs` | 자주 묻는 질문 (노출 중) |
| `GET /api/ai/categories` | 알뜰AI 카테고리 (노출 중) |
| `GET /api/ai/posts?category=&tag=&q=&sort=latest|popular&page=` | 알뜰AI 목록 — 첫 페이지 위에 상단 고정 글 1개, 20개씩 |
| `GET /api/ai/posts/{id}` | 알뜰AI 상세 + 관련 요금제 · 인터넷, 이전 · 다음 글, 같은 카테고리 글 |
| `POST /api/ai/posts/{id}/view` | 조회 수 (검색 로봇 제외, 화면에서 하루 한 번) |
| `GET /sitemap.xml` | 검색엔진용 sitemap — DB 기준 즉시 반영 (아래 "검색 노출") |

- 오류 응답은 RFC 9457 ProblemDetail (`400` · `404`)
- `/go` 는 DB에 등록된 URL로만 이동한다 (요청 값으로 받은 URL로 보내지 않음). 이동 기록은 비동기 저장, 개인정보 없음.

## 수집 배치 (im010-batch)

| 단계 | 내용 |
|---|---|
| 스케줄 | 1분마다 `crawl_schedule`(BA-01, 기본 매일 04:00)을 확인해 `crawl_job` 큐에 넣고 처리. 같은 제휴사는 동시에 돌지 않음 |
| 수집 | 제휴사 · 유형(후불 → 선불 → 이달의 요금제)별 등록 URL(탭마다 1개)을 모두 받아 합침. 여러 탭에 있는 요금제는 요금제 코드(`no`)로 1건 |
| 파서 | `RatePlanParser` — 7개사 공통 플랫폼의 카드형 · 목록형 두 가지 구조 |
| 보호 조건 | 접속 실패 · URL 하나라도 0건 · 필수 항목 실패 20% 초과 · 직전 대비 50% 넘게 감소 → 아무것도 반영하지 않음 + 알림 |
| 변경 감지 | 신규 · 변경 → `crawl_item` 점검 대기(BA-02), 같은 값은 기록만, 사라진 요금제는 자동 판매 종료 + 이달의 요금제에서 제외 |
| 재시도 | 실패한 유형만 30분 뒤, 최대 2회 |
| 탭 감시 | 사이트 메뉴에 등록되지 않은 새 탭이 보이면 알림 (`partner_tab`, 수집 안 함으로 확인하면 IGNORED) |
| 알림 | 알림함(`notification`)에 넣고 30초마다 메신저 채널 · 메일로 발송 (아래 "알림") |
| 보관 | 처리 끝난 수집 건은 30일 뒤 삭제 (매일 03:30) |

| 예약 게시 | 1분마다 게시 예약 시각이 지난 버전을 게시 (게시 중 버전 교체), 실패하면 알림 |

## 백오피스 (im010-admin · frontend/admin)

| 화면 | 내용 |
|---|---|
| CM-01 로그인 | 아이디 · 비밀번호 → OTP(TOTP, 처음이면 QR 등록) → 최초 로그인 비밀번호 변경. 5회 실패 30분 잠금, 30분 미사용 로그아웃 |
| 권한 | 권한 그룹 × 프로그램(ST-01) × 동작(조회 · 등록·수정 · 삭제 · 점검 · 승인 · 다운로드). 기본 그룹: 최고관리자 · 콘텐츠 운영자 · 접수 담당 · 조회 전용 |
| BA-02 요금제배치관리 | 점검 대기 · 승인 요청 · 변경 없음 · 판매 종료 · 제외. 수집값 수정, 점검 완료(→ 승인 요청), 제외(사유), 판매 재개 요청 |
| BA-03 승인관리 | 승인 = 요금제 · 버전 생성 후 PR-01 "게시 대기" (선택: 게시 예약 함께), 반려(사유) |
| PR-01 요금제관리 | 보완 입력 · 개통 URL · 게시 예약(10분 단위) · 즉시 게시 · 예약 취소 · 비노출 · 롤백(7일) · 버전 이력 · **메인 노출**(후불, 제휴사마다 1 · 2번째 지정 → 프런트 "제휴사별 요금제"에 2개씩, 빈 자리는 월 요금 낮은 순) |
| PA-01 제휴사관리 | 제휴사 정보 · 수집 URL(유형별 탭마다) 등록 · [테스트] · 사이트 탭 확인(미확인 · 수집 안 함) |
| BA-01 스케줄관리 | 제휴사별 주기 · 시각 · 사용, 즉시 실행, 실행 이력 |
| PR-01 [게시 일정] | 주간 · 월간 달력 (게시 완료 · 게시 예약) |
| BA-02 [기존 요금제와 연결] | 이름 · 코드만 바뀐 요금제를 기존 요금제의 변경으로 → 승인 시 판매 재개 · 코드 갱신 |
| PA-01 [인터넷] · PR-02 인터넷관리 | 인터넷 제휴업체(신청 페이지 URL · 담당자 · 계약 기간, 종료일 지나면 자동 종료) · 인터넷 상품(단독 · 결합) |
| RC-01 · RC-02 접수관리 | 개통하기 · 인터넷 신청 이동 기록 (개인정보 없음), 오늘 · 기간 · 제휴사별 건수, 엑셀 다운로드 |
| ST-01 프로그램관리 | 메뉴 이름 · 순서 · 사용 (ST-01 · ST-03은 끌 수 없음) |
| ST-02 관리자관리 | 계정 발급(임시 비밀번호 1회 표시) · 수정 · 퇴사, 잠금 해제 · 비밀번호 / OTP 초기화(최고관리자), **사내 IP 제한**(선택, 자기 주소가 목록에 있어야 켜짐) |
| ST-03 권한관리 | 권한 그룹 추가 · 이름 변경 · 삭제, 프로그램 × 동작 권한표 (최고관리자 그룹은 고정) |
| ST-04 약관관리 | 종류별 버전 · 시행일 · 게시 (게시 후 수정 불가, 새 버전으로) → 프런트 `/terms/service` · `/terms/privacy` (이전 · 시행 예정 버전 보기) |
| ST-05 접속이력관리 | 로그인 · 처리 · 다운로드 이력 조회 · 엑셀 다운로드 (수정 · 삭제 없음) |
| ST-06 Footer관리 | 사업자 정보 · 고객센터 · 고지 문구, 저장하면 바로 반영 + 변경 이력 |
| ST-07 1:1문의관리 [FAQ] | 분류 · 순서 · 노출 → 프런트 `/faq` ([1:1 문의]는 회원 기능과 함께 추후) |
| CT-01 알뜰AI 게시글관리 | 마크다운 글쓰기 · 미리보기, 썸네일 · 본문 이미지 올리기, AI 3줄 요약(운영자 확인 문장), 태그 · 출처 · 관련 요금제(3) · 인터넷(2), 제휴 표시 · 상단 고정(카테고리당 1개), 검색용 제목 · 설명 / 즉시 게시 · 게시 예약 · 비노출 · 삭제는 승인 · 삭제 권한 → 프런트 `/ai` |
| CT-02 알뜰AI 카테고리관리 | 이름 · 주소(`/ai/{주소}`) · 카드 배경 · 강조 색 · 순서 · 노출 (글이 있으면 지우지 않고 비노출) |

- 알뜰AI 본문은 서버에서 마크다운 → HTML 로 바꾸고 허용 태그만 남긴다 (스크립트 · iframe · `javascript:` 링크 제거, 외부 링크는 새 창 · nofollow)
- 이미지는 파일 내용으로 형식을 확인해 jpg · png · webp · gif 만 받는다 (SVG 불가, 5MB 이하). 저장 폴더 `IM010_UPLOAD_DIR`(기본 `/opt/im010/uploads`, 로컬은 `~/im010-uploads`)를 api · admin 이 같이 쓰고, 운영에서는 nginx 가 `/uploads/` 를 직접 내려준다
- 엑셀 다운로드는 UTF-8 BOM CSV (엑셀에서 바로 열림, 수식 주입 방지), 다운로드할 때마다 이력에 남는다

## 알림 (백오피스 7장)

```
배치 · 고객 API ─▶ 알림함(notification) ─▶ 배치 NotificationDispatcher (30초마다)
                                            ├─ 메신저 채널 (관리자관리 › 알림 채널, 채널별 받을 알림 종류)
                                            └─ 메일 (각 관리자 › 내 알림 설정, SMTP 설정 시)
```

| 알림 | 발생 |
|---|---|
| 수집 결과 요약 | 매일 09:00 하루 수집 결과 |
| 수집 실패 · 이상 | 접속 실패 · 보호 조건(6.3) · 작업 오류 (즉시) |
| 판매 종료 처리 · 메인 노출 제외 | 자동 판매 종료 · 이달의 요금제 자동 제외 |
| 점검 · 승인 지연 | 24시간 넘게 처리되지 않은 건 (매시 확인, 하루 한 번) |
| 게시 예약 실패 | 예약 게시 오류 |
| 포워딩 URL 없음 | 고객이 개통하기 · 상담 신청을 눌렀는데 URL이 없음 (같은 대상 하루 한 번) |
| 기준일 경과 | 게시 중 요금제의 최근 수집일이 3일보다 오래된 제휴사 (매일 09:10) |
| 사이트 탭 변경 | 미등록 탭 발견 · 등록 탭이 메뉴에서 사라짐 |
| 정기 현황 리포트 | 매일 08:00 — 서비스 상태(api · admin 헬스 체크) · 요금제(게시 중 전날 대비 증감 · 게시 전 · 비노출 · 변경 대기/예약 · 어제 판매 종료) · 어제 개통하기/상담 신청 클릭 · 점검/승인 대기 ([`DailyReport`](backend/im010-core/src/main/java/kr/co/im010/core/notify/DailyReport.java)). 백오피스 [지금 보내기]로 수동 발송 |

- **메신저**: Slack(Mattermost) · Microsoft Teams(Workflows 웹훅) · 잔디(커넥트) · 일반 웹훅 JSON · **카카오워크(봇)**. 채널 등록 · [테스트 발송]은 최고관리자, 웹훅 주소 · App Key 는 화면에서 가려 보인다
- **카카오워크**: 봇은 사람이 만든 채팅방에 보낼 수 없어 **봇이 방을 만든다** ([`KakaoWorkClient`](backend/im010-core/src/main/java/kr/co/im010/core/notify/KakaoWorkClient.java))
  1. 카카오워크 관리자 서비스 › 봇 관리 › Bot 개발에서 봇 생성 → App Key
  2. 백오피스 관리자관리 › 알림 채널 › [+ 채널 추가] › 메신저 = 카카오워크, 채널 이름 = 채팅방 이름(기본 "im010서비스 알림"), App Key, 멤버 이메일(카카오워크 가입 때 인증한 이메일, 한 줄에 한 명)
  3. [채팅방 만들기] → 봇이 그룹 방을 만들고 안내 메시지 (멤버가 다른 사람을 초대할 수 있게 열어 둔다). 멤버를 크게 바꾸면 [채팅방 다시 만들기], App Key 를 바꾸면 방 연결이 지워진다
  4. [테스트 발송]은 백오피스가 바로 보낸다. 알림 · 정기 리포트는 배치가 보낸다 (로컬은 배치 스케줄이 꺼져 있어 [지금 보내기]가 알림함에만 쌓인다)
- **메일**: 배치에 `SPRING_MAIL_HOST` · `SPRING_MAIL_PORT` · `SPRING_MAIL_USERNAME` · `SPRING_MAIL_PASSWORD`(+ STARTTLS) 를 주면 발송, 없으면 메일 건만 실패로 기록
- 실패하면 5분 · 10분 뒤 다시 보내고 3번 실패하면 포기 (알림 이력에 "일부 실패"), 알림 · 발송 기록은 90일 보관
- 메신저 채널도 메일 수신자도 없으면 "받을 곳 없음"으로 남는다 — 오픈 전에 채널을 하나 이상 등록할 것

- 세션 쿠키(HttpOnly · SameSite=Strict · 운영 Secure) + CSRF(쿠키 → `X-XSRF-TOKEN` 헤더)
- 승인한 수집값의 지문을 버전에 남겨, 운영자가 값을 고쳐 게시해도 같은 수집값이 다시 들어오면 변경 없음으로 본다

## 운영 서버 (Rocky Linux 9.8) 메모

- 개발계 = 로컬 PC(위 "로컬 실행"), 운영계 = 이 서버
- 서버: 211.119.128.187 (호스트명 IM010) · 32 vCPU · 메모리 9.4GiB · 디스크 195GB · SSH 22 · 운영 계정 `im010oper`
- PostgreSQL은 OS 기본 저장소 대신 **PGDG 공식 저장소**에서 설치 (17 이상 권장). 먼저 기본 모듈을 끈다: `dnf -qy module disable postgresql`
- Java 21: `dnf install java-21-openjdk-headless` (AppStream)
- nginx: `dnf module enable nginx:1.26 && dnf install nginx` — 설정 파일은 1.25.1+ 문법(`http2 on;`)이다. 기본 스트림(1.20)은 이 문법이 없어 쓰지 않는다
- SELinux 포트 등록(`semanage`)은 `policycoreutils-python-utils` 패키지가 필요하다 (설치돼 있음)
- 서버에 원래 있던 서비스: Zabbix agent(10050, 61.111.2.225에서만), rpcbind(111) — 외부에서는 iptables가 막는다
- **SELinux**: nginx → 8080 · 8081 프록시 허용 `setsebool -P httpd_can_network_connect 1`, nginx가 7945를 열 수 있게 `semanage port -a -t http_port_t -p tcp 7945`
- **방화벽 = iptables 서비스** (firewalld는 쓰지 않는다 — 둘을 같이 켜면 규칙이 충돌). 기본 정책 INPUT DROP + 허용 IP는 모든 포트 허용:
  `61.111.2.99` · `61.111.2.100` (TC_MANAGE) · `58.120.97.201` (TC_Office) · `61.111.2.225` (Zabbix) · DNS · 시간 서버
  - **443만 누구나(고객)**: DROP 규칙 앞에 `IM010_HTTPS` 규칙 (setup-letsencrypt.sh가 넣고 저장)
  - **80은 외부에 닫는다**: Let's Encrypt 발급 · 갱신하는 1분 남짓만 `IM010_ACME_TMP` 임시 규칙(저장 안 함)으로 열고 바로 뺀다 (`/usr/local/sbin/im010-acme-port80`, certbot pre/post hook). http:// 로 들어오는 고객은 연결되지 않으므로 주소는 항상 https:// 로 알린다
  - 7945는 따로 열지 않는다 — 허용 IP만 들어오고, nginx `allow`가 한 번 더 거른다
  - 8080 · 8081 · 5432는 열지 않는다 (api · admin은 127.0.0.1에만 바인딩)
- **포트 구성**: `www.im010.co.kr` 443 HTTPS (80은 허용 IP에서만 → 443 리다이렉트) · `admin.im010.co.kr` 7945 HTTPS만 (80/443으로 오는 admin 주소 · IP 직접 접속은 기본 서버가 끊음, 고객 주소의 `/admin/`은 404)
- 배포 파일
  - nginx: [`im010.conf`](deploy/nginx/im010.conf)(고객 80/443) · [`im010-admin.conf`](deploy/nginx/im010-admin.conf)(백오피스 7945 · 사내 IP 제한 선택) · [`im010-proxy.inc`](deploy/nginx/im010-proxy.inc) · 보안 헤더 [`im010-headers.inc`](deploy/nginx/im010-headers.inc) · [`im010-admin-headers.inc`](deploy/nginx/im010-admin-headers.inc)
  - TLS 인증서: **Let's Encrypt** 1장(www · admin, cert-name `im010`) — nginx는 `/etc/pki/nginx/<도메인>.crt|key`를 보고, 그 파일이 `/etc/letsencrypt/live/im010/`으로 연결된다. 발급 전에는 임시 자체 서명 인증서
  - 설치 스크립트: [`setup-nginx.sh`](deploy/scripts/setup-nginx.sh) → (DNS) → [`setup-letsencrypt.sh`](deploy/scripts/setup-letsencrypt.sh) `<메일>`(443 개방 포함). 발급 · 갱신 확인은 80 포트 webroot(`/var/www/letsencrypt`, 그동안만 80 임시 개방), admin 주소도 80에서는 확인 파일만 응답하고 나머지는 끊는다. 자동 갱신 `certbot-renew.timer` + 갱신 후 nginx reload
  - systemd: [`im010-api`](deploy/systemd/im010-api.service) · [`im010-admin`](deploy/systemd/im010-admin.service) · [`im010-batch`](deploy/systemd/im010-batch.service) (배치는 한 대에서만)
  - 환경 변수 예시: [`api.env`](deploy/api.env.example) · [`admin.env`](deploy/admin.env.example) · [`batch.env`](deploy/batch.env.example)
- 백오피스 첫 계정: `IM010_ADMIN_BOOTSTRAP_PASSWORD`를 넣고 시작 → 첫 로그인(OTP · 비밀번호 변경) 후 값을 지운다
- 운영 DB에는 `db/seed`(예시 데이터)가 실행되지 않는다 — `local` 프로필에서만 포함

## 검색 노출 (React SPA + 빌드 시 미리 렌더링)

고객 화면은 React SPA라 빈 `#root` 만으로는 검색엔진 · 링크 미리보기가 내용을 읽지 못한다. 그래서 **빌드할 때 운영 API에서 데이터를 받아 경로별 정적 HTML을 만든다** ([`scripts/prerender.mjs`](frontend/web/scripts/prerender.mjs), `npm run build` 마지막 단계).

- **im010 금주의 요금을 추천해요** (메인 · `/postpaid`, 주소 `#month`): 탭 5개마다 게시 중 요금제에서 규칙으로 제휴사별 1개 ([`weeklyTabs.js`](frontend/web/src/lib/weeklyTabs.js) — 화면과 미리 렌더링이 같은 파일, 운영 서버 매일 재생성은 `setup-prerender.sh` 가 `/opt/im010/prerender/weeklyTabs.js` 로 설치). 요금제가 없는 탭은 숨기고, 제휴사 순서는 화면을 열 때마다 랜덤. **후불 탭은 제휴사별 상위 3개를 날마다 하나씩 돌아가며** 보여 준다 (맞는 요금제가 1~2개면 그 안에서, 하루의 시작은 한국 시간 05:00 — [`partnerOrder.js`](frontend/web/src/lib/partnerOrder.js) 사용). 확인: `npm run check:weekly-tabs`
  | 탭 | 조건 | 제휴사 안에서 고르는 순서 |
  |---|---|---|
  | 영상많이 | 후불 · 할인 1~9개월(할인 없음 · 평생할인 제외) · 소진 후 5Mbps 이상(맞는 요금제가 하나도 없으면 3Mbps 이상) · 월 20,000원 이하 | 5G → 낮은 가격 |
  | 오래오래 | 후불 · 할인 24개월 이상(할인 없음 제외) · 소진 후 3Mbps 이상 · 1만원대 ~ 3만원대 | 5G → 1만 → 2만 → 3만원대 → 낮은 가격 |
  | 통화많이 | 후불 · 통화 무제한(표기 "무제한" · "기본 제공") | 5G → 낮은 가격 |
  | 알뜰하게 | 후불 · 월 1,000원 미만 | 5G → 낮은 가격 |
  | 선불은어때 | 선불 · 36,000원 이상 | 낮은 가격 1개 고정 (돌리지 않음) |
  - "N만원대" = N만원 이상 N+1만원 미만. 첫 화면 오른쪽은 계산기 (예전 선불 요금제 그림 카드는 없앰). 제휴사 수집 "이달의 요금제"는 고객 화면에 쓰지 않는다
- **제휴사 노출 순서 = 날마다 한 칸씩 회전** ([`partnerOrder.js`](frontend/web/src/lib/partnerOrder.js) — 화면과 미리 렌더링이 같은 파일): 백오피스 `sort_order`(→ code) 순서를 기준으로, 날짜 번호 mod 제휴사 수만큼 앞에서 돌린다. 제휴사마다 맨 앞에 서는 날이 차례로 돌아오고 하루 동안은 같은 순서. 하루의 시작은 **한국 시간 05:00** (매일 05:00 미리 렌더링과 같은 날짜). 제휴사 탭 · 제휴사별 묶음 · 헤더 드롭다운 · 푸터 · 메인 소개 줄이 따른다 (가격순 목록 · 금주의 요금 규칙은 별개). 날짜별 확인: `npm run check:partner-order`
- **요금제 변화 = NEW · 가격 인하 · 막 등장했어요(/new)** ([`planChanges.js`](frontend/web/src/lib/planChanges.js) — 화면과 미리 렌더링이 같은 파일): api 요금제 목록의 `firstPublishedAt`(처음 게시) · `priceDroppedAt` · `prevMonthlyPrice`(바로 앞 게시 버전보다 월 요금이 내려갔을 때만)로 판단. **처음 게시 5일 → 카드 이름 앞 NEW**, **월 요금 인하 5일 → 이전 가격 취소선 + "▼N원 인하"** (인상 · 기타 변경은 표시 안 함). 하루는 제휴사 회전과 같은 한국 시간 05:00 기준. 메인 바로가기 다섯 번째 "막 등장했어요"(옆 숫자 = 새로 나온 + 가격 내린) → /new 에서 새로 나온 · 가격 내린 탭, 날짜별 최신순. 날짜별 확인: `npm run check:plan-changes`
- **조건으로 찾고, 제휴사별로 비교해요** (메인 `#partners` · `/postpaid`, 예전 "내가 찾는 요금제를 직접 찾아요"(계산기) + "입점한 제휴사에서 소개해요"를 합침. 예전 `/find` 는 없애고 `/postpaid` 로 이동 — 화면 Navigate · 미리 렌더링 find/index.html(noindex + 바로 이동) · sitemap · 검색엔진설정 페이지 목록에서 뺌): [`PlanFinder.tsx`](frontend/web/src/components/PlanFinder.tsx) · 규칙 [`planFilters.ts`](frontend/web/src/lib/planFilters.ts)
  - 1줄 제휴사 탭(여러 곳) · 2줄 조건 버튼(통신망 · 데이터 · QoS · 음성 · 할인기간 · 월 요금) + 전체 초기화 · 자주 찾는 조건. PC는 버튼에 커서를 올리면 조건 창이 열리고 하나 고르면 닫힌다. 모바일은 [☰ 조건] 시트
  - 한 조건 안에서는 여러 개(하나라도 맞으면), 조건끼리는 모두 맞아야. 월 요금만 하나 (지금 월 요금 기준 "이하"). 칩 숫자 = 그 칩을 고르면 나오는 수, 0개는 흐리게
  - 데이터 ~10 · 10~50 · 50~100 · 100GB 초과(무제한 포함) / QoS 없음 · ~1 · ~3 · 3 초과 5 미만 · 5Mbps 이상 / 할인 없음 · 10개월 이하 · 11~24개월 · 24개월 초과(평생) / 음성 무제한 = 표기 "무제한" · "기본 제공"
  - 결과: 개수 · 고른 조건 태그 · [제휴사별](기본, 제휴사마다 2개 — 조건이 없으면 백오피스 메인 노출 지정) / [목록](12개씩 더 보기) · 정렬 3가지 · 조건이 있으면 "이 조건 최저가" 한 줄
- **서비스 메뉴** ([`serviceMenu.js`](frontend/web/src/lib/serviceMenu.js) — 화면과 미리 렌더링이 같은 파일, 운영 서버는 `setup-prerender.sh` 가 `/opt/im010/prerender/serviceMenu.js` 로 설치): 메인 소개 아래 바로가기 · 서비스 페이지(/weekly · /postpaid · /prepaid · /internet · /new) 위 탭 · 미리 렌더링 메뉴가 이 목록 하나를 쓴다 (5개, 알뜰AI 없음 — 헤더 · 푸터에 따로). 이름 · 순서는 여기만 고친다
- **서비스별 랜딩** (검색 결과에 서비스마다 따로 보이게 — 해시 주소 `/#prepaid` 등은 구글이 메인 한 페이지로 본다). 제목은 그대로(` | im010` 없음), 헤더 · 푸터 · 메인에서 일반 링크
  | 주소 | 제목 | 내용 |
  |---|---|---|
  | `/postpaid` | im010 - 나는 알뜰한 요금제 | im010 금주의 요금을 추천해요 · 제휴사별 후불 요금제 |
  | `/prepaid` | im010 - 나는 선불요금제 | 선불요금제 |
  | `/internet` | im010 - 나는 알뜰한 인터넷 | 인터넷 단독 · 인터넷 + TV 결합 |
  | `/ai` | im010 - 나는 알뜰한 통신경험을 원해! | 알뜰AI 전체 목록 |
  - 화면: [`ServiceLandingPage.tsx`](frontend/web/src/pages/ServiceLandingPage.tsx) · 미리 렌더링 `SERVICES` · sitemap(api)에도 포함. 메인의 `/#month` 등 섹션 주소는 그대로 동작
- 만드는 페이지 (`dist/<경로>/index.html`): `/` · `/postpaid` · `/prepaid` · `/internet` · `/faq` · `/ai` · `/ai/<카테고리>` · `/ai/posts/<id>/<slug>` · `/plans/<id>`(게시 중) · `/terms/service|privacy` · `/out`(noindex,nofollow)
  - (sitemap.xml 은 빌드에서 만들지 않는다 — 아래 api 엔드포인트)
  - 각 HTML: 페이지별 `<title>` · `meta description` · `link rel=canonical`(https://www.im010.co.kr 기준) · `og:title/description/url/image/type` · 본문 텍스트(요금제 목록 · 사양 · 글 본문 · FAQ, 내부 링크) · JSON-LD(WebSite · FAQPage · Article)
  - 본문은 `#root` 안에 넣는다. 브라우저에서는 React(`createRoot`)가 그 자리를 새로 그리므로 사람에게는 지금과 같은 화면이 보인다
  - `_gone/plans/<id>/index.html`: 판매 종료 요금제(번호를 차례로 조회해 찾음) → nginx가 **410** + 종료 안내 · 비슷한 요금제 링크(noindex)
  - `404.html`: 없는 경로 → nginx가 **404** (noindex, SPA가 떠서 404 화면이 보임)
  - `_shell.html`: 기본 메타만 있는 SPA 틀. **빌드 뒤에 새로 게시된 요금제 · 알뜰AI 글**은 미리 만든 HTML이 없어 이 틀로 200 응답 (Google은 JS를 실행해 읽는다)
  - `robots.txt`(`public/`): 네이버 로봇 `Yeti` 그룹을 따로 명시(서치어드바이저 권장) + 모든 로봇 `*`. 둘 다 `/go/` · `/out` · `/api/` 만 제외, Sitemap 위치. **콘텐츠 변경(요금제 종료 · 글 숨김 등)은 robots.txt 에 넣지 않는다** — robots 로 막으면 검색엔진이 410 · noindex 를 못 보고 검색 결과에 더 오래 남는다. 종료 · 숨김은 410 · 404 · sitemap 이 자동으로 처리한다. robots.txt 는 새 비공개 경로가 생길 때만(코드 변경과 함께) 고친다. 화면 배포 없이 바꿀 때: 서버에 올린 뒤 `sudo install -m 644 <파일> /opt/im010/web/robots.txt && sudo restorecon /opt/im010/web/robots.txt` (05시 배치는 robots.txt 를 건드리지 않음)
  - 기본 공유 이미지 `public/og-default.png`(1200x630, 시안 B-1: 파랑 · IBM Plex Sans KR · 메인 문구 "합리적인 알뜰한 통신생활!"). 글에 썸네일이 있으면 그 이미지
- **데이터 출처 = 운영 API**. 두 곳에서 만든다
  - 빌드할 때 (`npm run build`, `PRERENDER_API` 기본 `https://www.im010.co.kr`). API를 못 받으면 빌드가 멈춘다. 인터넷 없이 확인만 할 때 `PRERENDER_OFFLINE=1 npm run build` (데이터 없는 화면 — **운영 배포 금지**), 로컬 API로: `PRERENDER_API=http://localhost:8080 npm run build`
  - **운영 서버에서 데이터가 바뀌면 자동으로** 다시 만든다 (아래 "자동 미리 렌더링") — 요금제 게시 · 판매 종료(410), 알뜰AI 글 게시(예약 시각) · 수정, FAQ · 약관 · Footer · 검색엔진설정 변경이 **10분 안에** 반영된다
  - sitemap 은 api 가 요청마다 바로 반영, robots.txt 는 콘텐츠와 무관(아래)
  - 화면 코드를 바꿨을 때만 고객 화면을 빌드해 올린다: `npm run build` → `dist/` 를 서버에 올림 → `sudo bash deploy-web.sh <폴더>` ([`deploy-web.sh`](deploy/scripts/deploy-web.sh), 이전 화면 백업 · 상태 코드 확인). 배포 스크립트가 데이터 지문을 지워 다음 10분 점검에서 지금 데이터로 다시 만든다

### 자동 미리 렌더링 (운영 서버, 10분마다 · 바뀌었을 때만)

[`im010-prerender.timer`](deploy/systemd/im010-prerender.timer)(10분마다) → [`im010-prerender.sh`](deploy/prerender/im010-prerender.sh). jar 재시작 · vite 빌드 없이 **배포된 화면의 틀(`web/_shell.html`) + 서버 안 api(`127.0.0.1:8080`)** 로 `prerender.mjs` 만 돌린다.
- **바뀐 게 있을 때만**: api `GET /api/internal/content-version`([`ContentVersionMapper.xml`](backend/im010-core/src/main/resources/mapper/ContentVersionMapper.xml)) = 제휴사 · 게시 요금제(게시 버전 · 판매 종료) · 이달의 요금제 · 인터넷 상품 · FAQ · 약관 · Footer · 알뜰AI 카테고리 · 고객에게 보이는 글 · 검색엔진설정(`seo_*`) · 오늘 날짜(한국)의 md5. `/opt/im010/prerender/last-version` 과 같으면 바로 끝 (조회 수처럼 화면에 안 나오는 값은 빼서 쓸데없이 다시 만들지 않음). 날짜가 들어 있어 자정이 지나면 한 번은 다시 만든다(금주의 요금 · 새 글 표시). 서버 스크립트가 지문 뒤에 회전 날짜(한국 시간 05:00 기준)를 붙여, 데이터가 그대로여도 매일 05:00 에 한 번 더 다시 만든다(제휴사 순서 · 금주의 요금이 바뀌는 시각)
  - 이 주소는 서버 안에서만: nginx `location /api/internal/ { return 404; }` + api 도 서버 자신(loopback)이 아니면 404
  - 검사에 걸린 지문은 `failed-version` 에 적어 두고 같은 지문으로는 되풀이하지 않는다 (내용이 다시 바뀌거나 `PRERENDER_FORCE=1` 이면 다시)
- node 는 `im010` 계정 권한으로 빈 작업 폴더(`/opt/im010/prerender/work`)에만 쓴다. Node.js 22 는 Rocky AppStream 모듈 (npm 패키지 설치 없음)
- **바꾸지 않고 끝내는 경우** (기존 화면 유지 · 서비스 failed): api 오류 · 메인 미생성 · 게시 중 요금제 0개 · 요금제나 알뜰AI 글이 직전 화면보다 50% 밑으로 줄었을 때 (`PRERENDER_MIN_RATIO`)
- 교체: 지금 화면을 복사한 새 폴더에서 미리 렌더링 결과만 갈아 끼우고 `renameat2(RENAME_EXCHANGE)`로 `/opt/im010/web` 과 **한 번에 맞바꾼다**. 이전 화면은 `/opt/im010/web.prev`. 바꾼 뒤 `/` · `/faq` 가 200 이 아니면 즉시 되돌린다
- 화면 배포(`deploy-web.sh` · `deploy-app.sh`)와는 `/run/lock/im010-web.lock` 으로 겹치지 않는다
- 설치 · `prerender.mjs` 갱신: `sudo bash deploy/scripts/setup-prerender.sh <올린 폴더>` ([`setup-prerender.sh`](deploy/scripts/setup-prerender.sh) — 폴더에 `prerender/` · `systemd/` · `scripts/`)
  - 올린 폴더의 `prerender/` 구성: `frontend/web/scripts/prerender.mjs` · `frontend/web/src/lib/weeklyTabs.js` · `frontend/web/src/lib/serviceMenu.js` · `frontend/web/src/lib/partnerOrder.js` · `frontend/web/src/lib/planChanges.js` · `deploy/prerender/im010-prerender.sh` (화면 쪽 파일은 같은 커밋의 사본). `partnerOrder.js` 가 없는 예전 패키지로 다시 설치해도 멈추지 않고, 그 경우 미리 렌더링은 제휴사를 기준 순서로 쓴다. `planChanges.js` 가 없으면 /new 미리 렌더링만 건너뛴다
- 수동 1회(지문이 같아도 다시 만들려면 `PRERENDER_FORCE=1`): `sudo systemctl start im010-prerender.service` · 로그: `journalctl -u im010-prerender -n 50 --no-pager` · 다음 실행: `systemctl list-timers im010-prerender.timer`
- 감소 검사를 건너뛰고 강제로: `sudo PRERENDER_FORCE=1 /opt/im010/prerender/im010-prerender.sh` (요금제를 대량 종료한 날 등) · 되돌리기: `/opt/im010/web.prev` 를 `deploy-web.sh` 로 다시 배포
- **`sitemap.xml` = im010-api 가 요청마다 DB 기준으로 만든다** ([`SitemapController`](backend/im010-api/src/main/java/kr/co/im010/api/seo/SitemapController.java), nginx 가 `/sitemap.xml` 만 api 로 넘김). 게시 · 판매 종료 · 글 게시가 **빌드 없이 즉시** 반영된다 (응답 캐시 10분)
  - 담는 주소: 메인 · FAQ · 알뜰AI 목록 · 노출 카테고리 · 고객에게 보이는 글(게시 · 예약 시각 지남 · 노출 카테고리) · 게시 중 요금제(후불 · 선불) · **최근 30일 안에 판매 종료된 요금제**(lastmod = 종료일 `plan.ended_on`, 검색엔진이 다시 와서 410 을 빨리 확인하게 — 30일이 지나면 빠짐). 숨김 · 게시 전 요금제, 게시 전 글은 넣지 않는다
  - 30일이 지난 종료 요금제가 아직 검색에 보이면 Google Search Console 「삭제」(URL 일시 삭제) · 네이버 서치어드바이저 「웹 페이지 수집 요청」/「콘텐츠 삭제 요청」으로 직접 요청한다
  - `lastmod`: 요금제 = 요금 수집일, 글 = 본문 수정일(없으면 게시일), 카테고리 · 목록 = 그 안 최신 글, 메인 = 최신 수집일 · 최신 글 중 늦은 날, FAQ = 마지막 수정일 (한국 날짜)
  - 주소 기준 = `IM010_FRONT_BASE_URL`(운영 `https://www.im010.co.kr`), 글 주소의 slug 는 프런트 canonical 과 같은 인코딩(encodeURIComponent)
- **메인 · 기본 틀의 제목 · 설명 · og:title · og:description = 백오피스 환경설정 > 검색엔진설정(ST-08, `admin_setting` `seo_*`)**
  - nginx 가 `/` 와 기본 틀(`@shell`, 미리 렌더링 뒤 새 요금제 · 글)을 api `/api/site-html/home|shell` 로 넘기고, api([`SiteMetaService`](backend/im010-api/src/main/java/kr/co/im010/api/seo/SiteMetaService.java))가 배포된 정적 HTML(`IM010_WEB_DIR`, 기본 `/opt/im010/web`)의 네 값만 바꿔 응답한다 — **저장 후 1분 안에 반영** (설정 1분 캐시). api 가 404 · 5xx · 5초 초과면 nginx 가 정적 파일 그대로
  - 미리 렌더링(빌드 · 매일 05:00)도 `/api/site-meta` 를 읽어 메인 · `_shell.html` 에 같은 값을 넣는다 (이 API 가 없는 예전 api 면 기본값). 고객 화면 탭 제목(메인)도 같은 API
  - 하위 페이지(요금제 · 알뜰AI 글 · 서비스 랜딩 · FAQ)는 각자 제목 · 설명. OG 제목 · 설명을 비우면 사이트 제목 · 설명. 제목 60자 · 설명 80자 이내, `< >` 불가
  - 확인: `curl -s https://www.im010.co.kr/ | grep -E '<title>|description|og:title'`
- nginx ([`im010.conf`](deploy/nginx/im010.conf)): 미리 만든 HTML이 있는 경로만 200, 없는 경로는 404 / 판매 종료 요금제 410 / 빌드 뒤 새 요금제 · 글은 SPA 틀 200. `sitemap.xml` → api (`application/xml`), `robots.txt` 는 `text/plain`. 설정 변경 반영: `sudo bash deploy/scripts/setup-nginx.sh` (`nginx -t` 실패 시 되돌림). **api 를 먼저 배포한 뒤** nginx 를 반영한다 (예전 api 는 `/sitemap.xml` 이 없어 404)
- 확인: `curl -s https://www.im010.co.kr/faq | grep -E '<title>|canonical|description'` · `curl -sI https://www.im010.co.kr/없는주소` (404) · `curl -sI https://www.im010.co.kr/sitemap.xml` (application/xml)
- 검색엔진 등록: Google Search Console · 네이버 서치어드바이저에 `https://www.im010.co.kr/sitemap.xml` 제출

### www 없는 주소 (https://im010.co.kr)

nginx 443 server 블록이 `https://www.im010.co.kr$request_uri` 로 301 한다. 인증서(cert-name `im010`)에 `im010.co.kr` SAN이 있어야 하고, DNS에 `im010.co.kr` A 레코드(이 서버)가 있어야 한다. `setup-letsencrypt.sh` 가 www · admin · im010.co.kr 을 함께 발급한다. 이미 발급된 인증서에 apex만 더할 때:

```bash
sudo /usr/local/sbin/im010-acme-port80 open
sudo certbot certonly --webroot -w /var/www/letsencrypt --cert-name im010 --expand \
  -d www.im010.co.kr -d admin.im010.co.kr -d im010.co.kr
sudo /usr/local/sbin/im010-acme-port80 close
sudo nginx -t && sudo systemctl reload nginx
```

## 다음 단계

1. ~~제휴사 요금제 페이지 구조 확인~~ → Jsoup 확정 (서버 렌더링 HTML, 7개사 같은 플랫폼)
2. ~~im010-batch: 수집 · 변경 감지 · 판매 종료(보호 조건) · 스케줄~~
3. ~~3-1 백오피스 핵심: 로그인(OTP) · 권한 · PA-01 · BA-01~03 · PR-01 · 예약 게시~~
4. ~~3-2 백오피스: ST-01~07, RC-01 · RC-02, PR-02 · PA-01 [인터넷], 게시 일정 달력, 엑셀 다운로드, 사내 IP 제한, 기존 요금제와 연결~~
5. ~~알림: 메신저 채널(Slack · Teams · 잔디 · 웹훅) · 메일, 관리자별 수신 설정~~
6. ~~알뜰AI 1차: 프런트 `/ai` 목록 · 상세, 백오피스 CT-01 · CT-02~~ (기획: `im010_알뜰AI_기획서.md`) — 2차: AI 요약 초안 만들기, 메인 노출, 검색 노출용 미리 렌더링
7. 오픈 준비: Footer 실제 사업자 정보 · 약관 본문 등록, ~~검색 노출(미리 렌더링 · sitemap · robots · 404)~~, 운영 서버 배포 · TLS
8. 보류 · 1차 오픈 후: PR-03 프로모션관리(이달의 요금제 순서 · 배지, Hero, 이벤트), 회원 기능(MB-01 · 1:1 문의)
