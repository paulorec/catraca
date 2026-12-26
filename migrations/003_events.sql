CREATE TABLE events (
  id             text PRIMARY KEY,
  organizer_id   text NOT NULL REFERENCES users (id),
  name           text NOT NULL,
  starts_at      timestamptz NOT NULL,
  venue          text NOT NULL,
  capacity       integer NOT NULL CHECK (capacity BETWEEN 1 AND 1000000),
  price_cents    integer NOT NULL CHECK (price_cents BETWEEN 1 AND 100000000),
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  occupied_seats integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  -- Segunda barreira contra vender além da lotação; a primeira é o UPDATE condicional de quem ocupa a vaga.
  CONSTRAINT events_seats_within_capacity CHECK (occupied_seats BETWEEN 0 AND capacity)
);

CREATE INDEX events_organizer_id_idx ON events (organizer_id);
