# 수주·수행 프로세스 트래커 (Cloudflare Workers + D1)

사업수주부터 프로젝트 종료까지의 단계별 업무를 담당자가 완료 처리하면 다음 단계로 넘어가는 웹앱입니다.

- 로그인: `@didim.com` 메일로 받은 6자리 코드로 로그인합니다. 비밀번호는 없습니다.
- 역할: 처음 로그인한 사람은 "역할 미지정" 상태로 현황 보기만 가능합니다. 관리자가 **사용자 관리**에서 역할을 지정해야 업무를 처리할 수 있습니다.
- 권한: 업무 완료는 그 업무의 주담당 역할만 할 수 있고, 현재 진행 중인 단계의 업무만 처리됩니다. 서버에서 검사합니다.
- 데이터: Cloudflare D1(SQLite)에 저장됩니다.

## 폴더 구성

| 파일 | 내용 |
|---|---|
| `src/index.js` | Worker (API, 로그인, 권한 검사) |
| `src/process.js` | 단계 · 업무 · 주담당 정의 (업무를 바꿀 때는 이 파일만 수정) |
| `public/index.html` | 화면 |
| `schema.sql` | D1 테이블 |
| `wrangler.toml` | 배포 설정 |

## 배포 순서

준비: Node.js 18 이상, Cloudflare 계정

### GitHub Actions (권장)

워크플로: `.github/workflows/deploy.yml` (`main` push · `workflow_dispatch`).  
Repo Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (org Cloudflare, factory와 동일 계정).

배포 순서: D1 `schema.sql` remote 적용 → Worker deploy → `https://bpm.didim.app/` smoke.

### Local

```bash
npm install
npx wrangler login   # 또는 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID

# D1·database_id 는 이미 wrangler.toml 에 반영됨. 스키마만 적용:
npm run db:init

# vars: ADMIN_EMAILS / MAIL_FROM 필요 시 wrangler.toml 수정
npm run deploy
```

프로덕션: **https://bpm.didim.app** (`wrangler.toml` `[[routes]]` custom_domain).

메일 발송(선택, 별도 티켓): Cloudflare Email(`[[send_email]]`) 또는 `npx wrangler secret put RESEND_API_KEY`.

## 처음 사용

1. `ADMIN_EMAILS`에 넣은 주소로 로그인하면 자동으로 관리자가 됩니다.
2. 직원들이 각자 회사 메일로 한 번 로그인하면 사용자 목록에 나타납니다.
3. 관리자가 **사용자 관리**에서 이름과 역할(영업, 사업지원, PM, 수행그룹장, 센터장, 외주PM, 관리자)을 지정합니다.

## 로컬에서 시험하기 (메일 없이)

```bash
printf 'DEV_SHOW_CODE=1\nADMIN_EMAILS=admin@didim.com\n' > .dev.vars
npm run db:init:local
npm run dev        # http://localhost:8787
```

`DEV_SHOW_CODE=1`이면 메일 대신 화면에 코드가 표시됩니다. **배포 환경에는 절대 설정하지 마세요.** `.dev.vars`는 로컬에서만 읽힙니다.

## 보안 메모

- 로그인 코드와 세션 토큰은 DB에 해시로만 저장됩니다. 코드는 10분 유효, 5회 오입력 시 무효, 같은 주소로는 1분에 1회만 발송됩니다.
- 세션 쿠키: HttpOnly · Secure · SameSite=Lax, 30일 유지. 계정을 중지하면 즉시 로그아웃됩니다.
- 다른 사이트에서 보낸 변경 요청은 Origin 검사로 막습니다.
- 사내망에서만 열리게 하려면 Cloudflare Zero Trust의 **Access**를 이 Worker 앞에 추가로 둘 수 있습니다.

## 업무 정의 바꾸기

`src/process.js`에서 업무 이름 · 시기 · 주담당을 고치고 `npm run deploy` 하면 됩니다. 이미 완료 기록이 있는 업무의 `id`(p1, c1 등)는 바꾸지 마세요.
