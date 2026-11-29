CREATE TABLE login_attempts (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  failures     INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);

INSERT INTO login_attempts (id) VALUES (1);
