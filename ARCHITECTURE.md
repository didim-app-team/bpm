# Architecture

수주·수행 프로세스 트래커(bpm)를 Cloudflare Workers + D1 + Assets로 구현한다.  
컴포넌트 *내부*는 [src/DESIGN.md](src/DESIGN.md).

## 1. 계약사항

1. 브라우저·클라이언트는 **Worker HTTP(`/api/*`)만** 호출한다. D1에 직접 접근하지 않는다. `public/` 정적 파일은 Assets 바인딩으로 제공한다.
2. 인증은 **이메일 6자리 코드** → 세션 쿠키다. 비밀번호·JWT·PAT/`x-api-key`를 쓰지 않는다. 쿠키는 `sid`, **HttpOnly · Secure · SameSite=Lax**, 기본 30일.
3. 로그인 허용 메일은 `ALLOWED_DOMAIN`(기본 `didim.com`)만이다. 코드·세션 토큰은 D1에 **해시만** 저장한다. 코드 TTL·재발송 간격·시도 횟수 제한을 서버에서 강제한다.
4. `ADMIN_EMAILS`에 있는 주소는 첫 로그인(또는 재로그인) 시 역할 `관리자`로 승격된다. 역할이 비어 있으면 **현황 보기만** 가능하고 업무 완료·프로젝트 등록은 거부한다.
5. 업무 완료/해당없음은 **주담당 역할**(또는 관리자)만 가능하고, **현재 진행 단계**의 업무만 처리한다. 되돌리기는 본인 처리분(또는 관리자)만. 검사는 서버에서 한다.
6. 프로세스 정의(단계·업무·주담당)의 정본은 **`src/process.js`** 다. UI는 `/api/config`로 받아 그린다. 이미 `task_done`이 있는 업무 `id`는 바꾸지 않는다.
7. 상태를 바꾸는 요청은 **같은 Origin**만 허용한다(CSRF 가드).
8. 스키마·REST·권한·프로세스 규칙을 바꿀 때는 이 문서를 코드와 **함께(또는 먼저)** 갱신한다.
9. **범위 밖(Exclude):** OIDC/LDAP, Zero Trust Access 강제, R2/첨부, 멀티테넌트 Space, 비밀번호 계정, sw-factory 스택 이식.

요청 흐름: `Browser` → Assets(`public/`) 또는 `/api/*` → Worker → D1.  
메일: Cloudflare Email(`send_email`) 또는 Resend(`RESEND_API_KEY`); 로컬만 `DEV_SHOW_CODE=1`.

## 2. 컴포넌트

| 컴포넌트 | 경로 | 역할 | Bindings / 비고 |
| --- | --- | --- | --- |
| API Worker | `src/index.js` | REST, 로그인, 권한, 프로젝트·업무 | `DB`(D1), 선택 `EMAIL` / `RESEND_API_KEY` |
| Process 정의 | `src/process.js` | 역할·단계·업무·`currentStage`/`findTask` | 코드 상수 |
| UI Assets | `public/` | 단일 HTML SPA | `ASSETS` |
| D1 스키마 | `schema.sql` | users · login_codes · sessions · projects · task_done · events | `database_name=bpm` |
| Deploy | `wrangler.toml` · `.github/workflows/deploy.yml` | custom domain `bpm.didim.app`, CI deploy | org `CLOUDFLARE_*` secrets |

## 3. D1 스키마 (요약)

정본 파일: [schema.sql](schema.sql).

| 테이블 | 요지 |
| --- | --- |
| `users` | email UNIQUE, `role`(`''`=미지정), `active` |
| `login_codes` | email PK, `code_hash`, TTL·attempts·sent_at |
| `sessions` | `token_hash` PK → `user_id`, `expires_at` |
| `projects` | id, name, client, `pm` ∈ {`our`,`out`}, pm_name, amount, start_date |
| `task_done` | (project_id, task_id) PK, skip 여부, 처리자 |
| `events` | 이력(create/done/skip/undo) |

## 4. HTTP API (형태)

| Method | Path | 권한 | 요지 |
| --- | --- | --- | --- |
| GET | `/api/config` | 공개 | domain, roles, stageNames, process |
| POST | `/api/auth/request` | 공개 | 로그인 코드 발송 |
| POST | `/api/auth/verify` | 공개 | 코드 검증 → `Set-Cookie: sid` |
| POST | `/api/auth/logout` | 세션 | 세션 삭제·쿠키 만료 |
| GET/PATCH | `/api/me` | 로그인 | 나 / 이름 변경 |
| GET/POST | `/api/projects` | 로그인(+역할 for POST) | 목록 / 등록 |
| DELETE | `/api/projects/:id` | 관리자 | 프로젝트·관련 행 삭제 |
| GET | `/api/projects/:id/events` | 로그인 | 이력 |
| POST | `/api/projects/:id/tasks/:taskId` | 역할 지정 | body `{action: done\|skip\|undo}` |
| GET | `/api/users` | 관리자 | 사용자 목록 |
| PATCH | `/api/users/:id` | 관리자 | name/role/active (`active=false` 시 세션 삭제) |

에러 본문: `{ "error": "…" }` + 4xx/5xx.

## 5. 세션·메일 vars

| 이름 | 용도 |
| --- | --- |
| `ALLOWED_DOMAIN` | 로그인 메일 도메인 |
| `ADMIN_EMAILS` | 쉼표 구분; 첫 로그인 시 관리자 |
| `MAIL_FROM` / `MAIL_FROM_NAME` | 코드 메일 From (정본 `hitl@didim.app`, org HITL) |
| `EMAIL` (binding) | Cloudflare Email Service |
| `RESEND_API_KEY` (secret) | Resend 대체 |
| `DEV_SHOW_CODE` | 로컬만; 응답에 `devCode` (배포 금지) |
