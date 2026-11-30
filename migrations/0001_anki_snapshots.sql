CREATE TABLE study_sources (
  user_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  active_id TEXT,
  previous_id TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, source_id),
  FOREIGN KEY (user_id, source_id, active_id) REFERENCES imports (user_id, source_id, id),
  FOREIGN KEY (user_id, source_id, previous_id) REFERENCES imports (user_id, source_id, id)
);

CREATE TABLE imports (
  user_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  metadata TEXT NOT NULL CHECK (json_valid(metadata)),
  PRIMARY KEY (user_id, source_id, id),
  FOREIGN KEY (user_id, source_id) REFERENCES study_sources (user_id, source_id)
);

CREATE TABLE snapshot_records (
  user_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  import_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('deck', 'preset', 'notetype', 'note', 'card', 'review', 'settings')),
  id TEXT NOT NULL,
  parent_id TEXT,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  PRIMARY KEY (user_id, source_id, import_id, kind, id),
  FOREIGN KEY (user_id, source_id, import_id) REFERENCES imports (user_id, source_id, id) ON DELETE CASCADE
);

CREATE INDEX snapshot_parent ON snapshot_records (user_id, source_id, import_id, kind, parent_id);
