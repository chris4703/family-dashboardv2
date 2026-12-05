CREATE TABLE family_typing_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  day TEXT NOT NULL,
  seconds REAL NOT NULL CHECK(seconds >= 1 AND seconds <= 30),
  correct INTEGER NOT NULL CHECK(correct >= 0),
  attempted INTEGER NOT NULL CHECK(attempted >= correct),
  wpm REAL NOT NULL CHECK(wpm >= 0),
  accuracy REAL NOT NULL CHECK(accuracy >= 0 AND accuracy <= 100),
  created_at TEXT NOT NULL
);
CREATE INDEX family_typing_week ON family_typing_runs(day,user_id);
