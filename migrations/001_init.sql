CREATE TABLE IF NOT EXISTS transcripts (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  video_title TEXT,
  channel_name TEXT,
  language_code TEXT NOT NULL,
  caption_type TEXT NOT NULL,
  duration_seconds INTEGER,
  segment_count INTEGER,
  segments_json TEXT NOT NULL,
  full_text TEXT NOT NULL,
  thumbnail_url TEXT,
  available_languages_json TEXT,
  fetched_at TEXT DEFAULT (datetime('now')),
  UNIQUE(video_id, language_code)
);

CREATE INDEX IF NOT EXISTS idx_transcripts_video_id ON transcripts(video_id);
CREATE INDEX IF NOT EXISTS idx_transcripts_fetched_at ON transcripts(fetched_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS transcripts_fts USING fts5(
  video_title, channel_name, full_text,
  content='transcripts',
  content_rowid='rowid'
);

-- Triggers to keep FTS in sync
CREATE TRIGGER IF NOT EXISTS transcripts_ai AFTER INSERT ON transcripts BEGIN
  INSERT INTO transcripts_fts(rowid, video_title, channel_name, full_text)
  VALUES (new.rowid, new.video_title, new.channel_name, new.full_text);
END;

CREATE TRIGGER IF NOT EXISTS transcripts_ad AFTER DELETE ON transcripts BEGIN
  INSERT INTO transcripts_fts(transcripts_fts, rowid, video_title, channel_name, full_text)
  VALUES ('delete', old.rowid, old.video_title, old.channel_name, old.full_text);
END;

CREATE TRIGGER IF NOT EXISTS transcripts_au AFTER UPDATE ON transcripts BEGIN
  INSERT INTO transcripts_fts(transcripts_fts, rowid, video_title, channel_name, full_text)
  VALUES ('delete', old.rowid, old.video_title, old.channel_name, old.full_text);
  INSERT INTO transcripts_fts(rowid, video_title, channel_name, full_text)
  VALUES (new.rowid, new.video_title, new.channel_name, new.full_text);
END;
