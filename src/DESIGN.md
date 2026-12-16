# src/DESIGN.md

Worker·프로세스 모듈 *내부* 설계. 컴포넌트 *간* 계약은 [ARCHITECTURE.md](../ARCHITECTURE.md).

## 모듈

| 파일 | 책임 |
|------|------|
| `index.js` | `fetch` 라우터, 인증, 프로젝트/업무/사용자 API, Origin 가드, Assets 위임 |
| `process.js` | `ROLES` · `STAGE_NAMES` · `PROCESS`(`our`/`out`) · `currentStage` · `findTask` |

UI는 `public/index.html`이 `/api/config`·`/api/projects` 등을 호출한다(이 폴더 밖).

## 인증 흐름

1. `POST /api/auth/request` — 도메인 검사 → 코드 해시 upsert → 메일(또는 `DEV_SHOW_CODE`)
2. `POST /api/auth/verify` — 해시·TTL·attempts → 유저 upsert → `sessions` insert → `sid` 쿠키
3. 이후 요청 — 쿠키 → `token_hash` 조인 → `active`·만료 검사

## 업무 진행

- 프로젝트 `pm`이 `our`/`out`이면 `PROCESS` 트랙이 갈린다(착수·진행 단계).
- `currentStage(pm, done)` = 첫 미완료 업무가 남은 단계 인덱스.
- `done`/`skip`/`undo`는 ARCHITECTURE §1.5 규칙을 `taskAction`에서 강제.

## Commands

```bash
# 루트에서
npm install
npm run db:init:local   # 로컬 D1 스키마
npm run dev             # http://localhost:8787
npm run db:init         # remote D1 (배포 계정)
npm run deploy          # wrangler deploy
npm run test:e2e:install
npm run test:e2e        # Playwright (로그인 DEV_SHOW_CODE + 현황 보드)
```

로컬 메일 없이: `.dev.vars`에 `DEV_SHOW_CODE=1` + `ADMIN_EMAILS=…` (README quickstart).  
`DEV_SHOW_CODE=1`이면 `sendMail`이 EMAIL/Resend보다 **먼저** `dev`를 반환한다(프로덕션 `[vars]`에 넣지 말 것).  
E2E는 webServer `cwd`를 repo root로 두고 `.dev.vars`·`db:init:local`·`wrangler dev --config ./wrangler.toml`를 기동한다  
(`playwright test -c e2e/…` 기본 cwd는 `e2e/`라 root로 고정하지 않으면 `DEV_SHOW_CODE`가 안 먹음).  
(공장 트리 아래에 checkout된 경우 상위 `.wrangler/deploy` 리다이렉트를 피하려면 `--config` 유지.)
