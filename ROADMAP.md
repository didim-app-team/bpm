# Roadmap

bpm 수행 계획. 계약 정본은 [ARCHITECTURE.md](ARCHITECTURE.md).

체크리스트: `- [ ]` 할 일 · `- [x]` 완료 · `- [-]` 취소/won't-do · `- [~]` 연기.

---

## 결정 로그

| 날짜 | 결정 | 근거 |
|------|------|------|
| 2026-12 | 스택 = Cloudflare Workers + D1 + Assets (단일 Worker) | first-upload · wrangler.toml |
| 2026-12 | 인증 = `@didim.com` 메일 6자리 코드 + 세션 쿠키 (비밀번호 없음) | ARCHITECTURE §1.2–3 |
| 2026-12 | 프로세스 정본 = `src/process.js` (PPT 양식 반영) | ARCHITECTURE §1.6 |
| 2026-12 | 프로덕션 호스트 = `bpm.didim.app` custom domain | wrangler `[[routes]]` |
| 2026-12 | CI 배포 = `.github/workflows/deploy.yml` (main push · workflow_dispatch), org `CLOUDFLARE_*` | PR #1 |
| 2026-12 | 메일 벤더 최종 계약은 별도(CF Email 또는 Resend) | milestone Non-goals |
| 2026-12-18 | Cloudflare Zero Trust Access 미적용 (Exclude 유지) | 로그인은 email 발송 token만 · 암호 없음 — Eric |

순서: **M0(업로드) → M1(Cloudflare 배포) → M2(문서) → M3(메일·admin 운영) → M4(E2E)**.

---

## M0 — first upload

초기 Worker·스키마·UI·프로세스 정의 커밋.

- [x] `src/index.js` · `src/process.js` · `public/` · `schema.sql` · `wrangler.toml`
- [x] npm scripts: `dev` / `deploy` / `db:init` / `db:init:local`

---

## M1 — Cloudflare 배포 (current)

org Cloudflare 계정으로 GH Actions 배포 · `https://bpm.didim.app` 스모크.

- [x] D1 `database_id` wrangler 반영
- [x] `.github/workflows/deploy.yml` (schema remote → wrangler deploy → curl smoke)
- [x] Repo Secrets `CLOUDFLARE_API_TOKEN` · `CLOUDFLARE_ACCOUNT_ID` (org 계정)
- [~] `bpm.didim.app` DNS/HTTPS 안정 확인 — 배포 워크플로 스모크 기준; DNS 잔여면 운영 티켓
- [x] 로그인 코드 메일 발송 채널 확정·동작 — Cloudflare Email (`[[send_email]]`)
- [x] `ADMIN_EMAILS` 실목록 — `suyoo@didim.com`, `shkim@didim.com`

---

## M2 — L0 문서 first-draft

공장 문서 레이아웃에 맞춰 ARCHITECTURE / ROADMAP / DESIGN / AGENTS Status / README quickstart.

- [x] `ARCHITECTURE.md` §1 계약 + Worker/D1/메일/세션 형태
- [x] `ROADMAP.md` current 마일스톤 반영
- [x] `src/DESIGN.md` + `## Commands`
- [x] `AGENTS.md` Status · 레이아웃 표 정리
- [x] `README.md` 방문자 quickstart + 문서 링크(계약 복붙 금지)

---

## M3 — 메일·admin 운영 마무리

- [x] 발신 도메인·벤더 — Cloudflare Email (`[[send_email]]` name=`EMAIL`); `MAIL_FROM=hitl@didim.app` (org HITL From · factory `HITL_MAIL_FROM`와 동일)
- [x] 실 `ADMIN_EMAILS` 반영 — `suyoo@didim.com`, `shkim@didim.com`
- [-] (선택) Zero Trust Access — won't-do: Exclude 유지; email token 로그인만(암호 없음) — Eric 2026-12-18

---

## M4 — E2E 골격

- [x] 핵심 플로우 E2E 1회 실행 증거 (실패는 별도 티켓)
- [x] 실패 재현·수정 루프는 기능 티켓으로 분리

---

## 미결정 / Non-goals

- 도메인 로직 재설계 · sw-factory 스택 이식 · Access 강제: Non-goals
- 메일 벤더 최종: M3
- DNS residual: M1 운영 잔여
