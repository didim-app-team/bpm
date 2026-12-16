-- 수주·수행 프로세스 트래커 D1 스키마
-- 적용: npx wrangler d1 execute project-tracker-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS users (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT NOT NULL UNIQUE,          -- 소문자로 저장, @didim.com 만 허용
  name        TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT '',      -- '' = 역할 미지정 (보기만 가능)
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL,
  last_login  INTEGER NOT NULL DEFAULT 0
);

-- 이메일로 보낸 로그인 코드 (해시로만 저장, 10분 유효, 5회 시도 제한)
CREATE TABLE IF NOT EXISTS login_codes (
  email       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  expires_at  INTEGER NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  sent_at     INTEGER NOT NULL
);

-- 로그인 세션 (쿠키에는 토큰 원문, DB에는 해시만 저장)
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  client      TEXT NOT NULL,
  pm          TEXT NOT NULL CHECK (pm IN ('our','out')),
  pm_name     TEXT NOT NULL DEFAULT '',
  amount      INTEGER NOT NULL DEFAULT 0,
  start_date  TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL
);

-- 업무별 현재 완료 상태 (프로젝트당 업무 1행)
CREATE TABLE IF NOT EXISTS task_done (
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id     TEXT NOT NULL,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name   TEXT NOT NULL,
  role        TEXT NOT NULL,
  skip        INTEGER NOT NULL DEFAULT 0,
  at          INTEGER NOT NULL,
  PRIMARY KEY (project_id, task_id)
);

-- 처리 이력 (완료 · 해당없음 · 되돌리기 · 등록 모두 기록)
CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id     TEXT,
  action      TEXT NOT NULL,
  user_name   TEXT NOT NULL,
  role        TEXT NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_project ON events(project_id, at);
