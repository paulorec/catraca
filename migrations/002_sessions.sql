CREATE TABLE sessions (
  -- SHA-256 do token, em hexadecimal. O token puro só existe no cookie.
  token_hash text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
