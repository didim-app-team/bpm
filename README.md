# 수주·수행 프로세스 트래커

사업수주부터 프로젝트 종료까지 단계별 업무를 역할별로 완료하는 웹앱입니다.  
스택: Cloudflare Workers + D1 + Assets. 프로덕션: **https://bpm.didim.app**

계약·스키마·API: [ARCHITECTURE.md](ARCHITECTURE.md) · 일정: [ROADMAP.md](ROADMAP.md) · Worker 내부: [src/DESIGN.md](src/DESIGN.md) · 에이전트: [AGENTS.md](AGENTS.md)

## Quickstart (로컬)

Node.js 18+, Cloudflare 계정(또는 로컬 D1만).

```bash
npm install
printf 'DEV_SHOW_CODE=1\nADMIN_EMAILS=admin@didim.com\n' > .dev.vars
npm run db:init:local
npm run dev   # http://localhost:8787
```

`DEV_SHOW_CODE=1`이면 메일 대신 화면에 로그인 코드가 보입니다. **배포 환경에는 넣지 마세요.** `.dev.vars`는 로컬 전용입니다.

## E2E (로컬)

```bash
npm run test:e2e:install   # 최초 1회 Chromium
npm run test:e2e           # 로그인 코드 + 현황 보드 스모크
```

## 배포

GitHub Actions(권장): `.github/workflows/deploy.yml` — `main` push 또는 `workflow_dispatch`.  
Repo Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

로컬 수동:

```bash
npm run db:init    # remote D1 schema
npm run deploy
```

`ADMIN_EMAILS` / `MAIL_FROM` 등은 `wrangler.toml` `[vars]`. 메일 시크릿은 `npx wrangler secret put RESEND_API_KEY` 또는 `[[send_email]]` 바인딩(ARCHITECTURE §5).

## 폴더

| 경로 | 역할 |
|------|------|
| `src/` | Worker API · 프로세스 정의 |
| `public/` | UI |
| `schema.sql` | D1 |
| `wrangler.toml` | 배포·바인딩 |
