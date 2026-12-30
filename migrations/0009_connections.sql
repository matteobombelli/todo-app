-- Connections between users, one row per direction: user_id has agreed to connect with peer_id. A row
-- on its own is a request waiting for peer_id; once both exist, each sees the other's events
-- (worker/services/connections.ts). Declining, cancelling and disconnecting delete both.
-- color and shown are how peer_id's events look on user_id's calendar.
CREATE TABLE connections (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  peer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  color TEXT NOT NULL,
  shown INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, peer_id),
  CHECK (user_id <> peer_id)
);

CREATE INDEX idx_connections_peer ON connections(peer_id);
