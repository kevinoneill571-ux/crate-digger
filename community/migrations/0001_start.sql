-- People who can upload. Each has an invite code you made for them.
CREATE TABLE uploaders (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- Packs. status: uploading -> pending (waiting for you) -> live, or rejected / paused.
CREATE TABLE packs (
  id TEXT PRIMARY KEY,
  uploader TEXT NOT NULL REFERENCES uploaders(code),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  license TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL DEFAULT 0,
  files INTEGER NOT NULL DEFAULT 0,
  words TEXT NOT NULL DEFAULT '',
  has_cover INTEGER NOT NULL DEFAULT 0,
  upload_id TEXT,
  created_at TEXT NOT NULL,
  live_at TEXT
);
CREATE INDEX packs_status ON packs(status);
CREATE INDEX packs_uploader ON packs(uploader);

-- "Report this pack".
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pack TEXT NOT NULL,
  reason TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
