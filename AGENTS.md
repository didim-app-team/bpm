# [AGENTS.md](http://AGENTS.md)

This file provides guidance to AI coding assistants (Claude Code, Codex, Gemini, ...) when working with code in this repository. `CLAUDE.md`와 `GEMINI.md`는 이 파일로의 심볼릭 링크다 — 정본은 `AGENTS.md` 하나.

에이전트·기여자가 **무엇을 어디서 읽고 어떻게 실행하는지**만 담는다. 불변 규칙은 [ARCHITECTURE.md](ARCHITECTURE.md), 일정은 [ROADMAP.md](ROADMAP.md).

## 1. Documentation layout (문서 용도)

각 문서는 하나의 명확한 용도만 가진다. 같은 내용을 여러 문서에 중복하지 않는다. 한쪽을 고칠 때 다른 쪽이 같이 바뀌어야 한다면 잘못 나눈 것이므로 합치거나 한쪽이 다른 쪽을 참조하게 만든다.

| 파일 | 용도 | 위치 |
|------|------|------|
| `AGENTS.md` (이 파일, 정본) ← `CLAUDE.md`, `GEMINI.md` 심볼릭 | 수행 방법 + 문서 레이아웃 + 현황 | 루트 |
| `ARCHITECTURE.md` | **계약사항(불변 규칙)** + 컴포넌트 *간* 인터페이스 형태(스키마·API·세션) | 루트 |
| `README.md` | 저장소 방문자용 소개 + 로컬 quickstart | 루트 |
| `ROADMAP.md` | 수행 계획(마일스톤·순서·미결정 항목) | 루트 |
| `src/DESIGN.md` | Worker·process *내부* 설계 + `## Commands` | `src/` |
| `e2e/DESIGN.md` | Playwright harness 내부 + 실패→기능 티켓 분리 절차 | `e2e/` |
| `schema.sql` | D1 테이블 정본 | 루트 |
| `wrangler.toml` | Worker·D1·Assets·custom domain·vars | 루트 |
| `public/` | 정적 UI (Assets) | `public/` |
| `.github/workflows/deploy.yml` | main push · workflow_dispatch → D1 schema + deploy + smoke | `.github/workflows/` |

규칙:

- **ARCHITECTURE.md §1 (계약) vs §2 이후 (형태).** §1은 "지켜야 하는 규칙(왜)" — 짧고 단정적. §2 이후는 "그 규칙을 구현하는 모양(어떻게)" — 스키마·필드·API 목록. 규칙이 바뀌면 §1을 먼저 고치고 §2 이후를 따라 고친다.
- **ARCHITECTURE.md vs `src/DESIGN.md`.** ARCHITECTURE는 컴포넌트 *간*, DESIGN은 Worker *내부*. 같은 내용을 양쪽에 적지 않는다.
- **README.md vs ARCHITECTURE / DESIGN.** README는 인간 방문자용. 계약·내부 설계는 복사하지 않고 **링크만**.
- 파일이 새로 생기거나 용도가 바뀌면 위 표를 즉시 갱신한다. 빈 stub을 만들지 않는다.

## 2. 수행 방법 (How we work in this repo)

- 계획·설계·구현 변경은 해당 문서를 먼저(또는 함께) 고친다: 계획 → `ROADMAP.md`, 계약·스키마·API → `ARCHITECTURE.md`, Worker 내부 → `src/DESIGN.md`, 워크플로 → 이 파일.
- 업무 정의만 바꿀 때는 `src/process.js`만 수정하고, 완료 이력이 있는 업무 `id`는 바꾸지 않는다.
- 컴포넌트에 첫 코드가 들어오면 `DESIGN.md`에 `## Commands`를 기록한다. 존재하지 않는 명령을 만들지 않는다.
- 개발은 TDD를 지향한다(스켈레톤 → 테스트 → 구현). E2E는 ROADMAP M4.
- 한국어/영어 혼용을 허용한다. 한 문서 내 일관성만 지킨다(한국어 본문 + 영어 식별자).

## 3. Status

**M1–M3** 완료. **M4** E2E 골격 완료(증거 + 실패→기능 티켓 분리 절차). 로컬: `npm install` → `.dev.vars` + `npm run db:init:local` → `npm run dev`. E2E: `npm run test:e2e`. 배포: `main` push 또는 `gh workflow run deploy.yml`. 프로덕션: https://bpm.didim.app .
