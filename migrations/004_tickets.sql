CREATE TABLE tickets (
  id              text PRIMARY KEY,
  event_id        text NOT NULL REFERENCES events (id),
  -- Nulo na venda por parceiro.
  participant_id  text REFERENCES users (id),
  buyer_email     text NOT NULL,
  code            text NOT NULL UNIQUE CHECK (code ~ '^[2-9A-HJKMNP-Y]{8}$'),
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  -- Preço vigente no momento da compra; não acompanha o preço do evento.
  price_cents     integer NOT NULL,
  card_last4      text NOT NULL,
  -- Resposta do gateway, decidida na compra e aplicada quando gateway_due_at vence.
  gateway_outcome text NOT NULL CHECK (gateway_outcome IN ('approved', 'declined')),
  gateway_due_at  timestamptz NOT NULL,
  checked_in_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tickets_check_in_status
    CHECK (checked_in_at IS NULL OR status IN ('confirmed', 'refunded'))
);

CREATE INDEX tickets_event_id_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_participant_id_idx ON tickets (participant_id);
CREATE INDEX tickets_gateway_due_at_idx ON tickets (gateway_due_at) WHERE status = 'pending';
