CREATE TABLE label (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  name_key   TEXT    NOT NULL UNIQUE,
  color      TEXT    NOT NULL CHECK (color IN ('tomato','amber','olive','teal','blue','violet','pink','slate')),
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
