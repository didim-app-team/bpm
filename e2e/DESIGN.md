# e2e/DESIGN.md

Playwright E2E harness *내부* 설계. Worker 계약은 [ARCHITECTURE.md](../ARCHITECTURE.md), Worker 모듈은 [src/DESIGN.md](../src/DESIGN.md).

## 범위

| 파일 | 책임 |
|------|------|
| `playwright.config.js` | webServer(`cwd`=repo root)·baseURL·타임아웃·리포터 |
| `smoke.spec.js` | 로컬 `DEV_SHOW_CODE` 로그인 + 현황 보드·`/api/config` 스모크 |

프로덕션 메일 FS·CF Email HITL은 이 harness 범위 밖이다. 로컬 게이트와 분리한다.

## Commands

```bash
# 루트에서
npm run test:e2e:install   # 최초 1회 Chromium
npm run test:e2e           # smoke.spec.js
```

`playwright test -c e2e/…` 기본 cwd는 `e2e/`다. wrangler는 **repo root** `.dev.vars`만 읽으므로 config의 `webServer.cwd`를 root로 둔다. 그렇지 않으면 `DEV_SHOW_CODE`가 안 먹고 메일 경로 UI로 떨어진다.

## 실패 → 기능 티켓 분리

ROADMAP M4: harness 티켓은 **실행 증거(통과/실패 요약)** 만 남긴다. 재현·수정 루프는 **기능 티켓**으로 분리한다.

### 절차

1. `npm run test:e2e` 실패 → harness 티켓 코멘트에 로그·스크린샷·재현 커맨드만 남긴다.
2. 원인 분류: **harness**(cwd·의존성·설정) vs **제품**(UI/API/계약).
3. New 기능 티켓을 연다 — 제목에 증상, 본문에 Repro·AC·Non-goals. harness 티켓에는 id 링크만(제품 패치 금지).
4. 기능 티켓에서 TDD로 고치고 `test:` 증거 후 리뷰 핸드오프.
5. harness를 다시 돌려 green이면 harness 티켓 Done. 제품 커밋·PR은 기능 티켓 쪽.

제품 실패가 0건이면 분리 티켓을 만들지 않고, 이 절차·예시만 문서에 남긴다.

### 예시 (실사례)

| | |
|--|--|
| 증상 | login smoke fail — `#amsg`가 메일 실패 UI |
| 재현 | clean checkout → `npm i` → `npm run test:e2e` (사전 `.dev.vars` 없음) |
| 원인 | webServer cwd=`e2e/` → `.dev.vars`가 `e2e/`에만 생김; wrangler는 root만 로드 |
| 분리 티켓 | `1b588404` — E2E harness: `.dev.vars` cwd → `DEV_SHOW_CODE` 미적용 |
| 수정 | `webServer.cwd` = repo root (PR #4) |
| 참고 | org-wiki `wiki/bpm/e2e-dev-vars-cwd.md` |

잘못된 예: harness 증거 티켓에서 cwd 패치까지 한꺼번에 머지해 증거와 수정을 섞는 것.
