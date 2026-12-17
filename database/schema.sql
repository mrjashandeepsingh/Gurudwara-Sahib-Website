CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_en TEXT NOT NULL,
    title_pa TEXT NOT NULL,
    description_en TEXT NOT NULL DEFAULT '',
    description_pa TEXT NOT NULL DEFAULT '',
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    poster_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS events_end_at_idx ON events (end_at);
CREATE INDEX IF NOT EXISTS events_start_at_idx ON events (start_at);

CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_en TEXT NOT NULL,
    title_pa TEXT NOT NULL,
    alt_en TEXT NOT NULL,
    alt_pa TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'community'
        CHECK (category IN ('darbar', 'baba', 'community', 'samagam')),
    image_url TEXT NOT NULL,
    created_at TEXT NOT NULL
);
