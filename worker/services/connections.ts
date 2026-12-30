import type { User } from "../../shared/api";
import type { Connection, ConnectionPatch, SharedEvent } from "../../shared/connections";
import { addDays, convertTime } from "../../shared/dates";
import type { PaletteKey } from "../../shared/palette";
import { compareOccurrences, occurrencesInRange } from "../../shared/recurrence";
import { HttpError } from "../router";
import { toRecord } from "./records";

// Connections and what they share: each other's events, read-only. The connections table holds one
// row per direction (migrations/0009), so nobody's events are shared before both have agreed.

// Each connection adds a calendar's worth of rows to every range the app asks for.
export const MAX_CONNECTIONS = 50;

// The colours new connections get, in turn. Blue last: it's what a new event of one's own starts as.
const COLORS: PaletteKey[] = ["purple", "teal", "orange", "green", "red", "indigo", "yellow", "brown", "gray", "blue"];

/** The user's connections and the requests either way, by email. */
export async function listConnections(db: D1Database, userId: string): Promise<Connection[]> {
  const { results } = await db
    .prepare(
      `SELECT u.id AS user_id, u.email, COALESCE(mine.color, 'gray') AS color, COALESCE(mine.shown, 1) AS shown,
         CASE WHEN mine.user_id IS NULL THEN 'incoming' WHEN theirs.user_id IS NULL THEN 'outgoing' ELSE 'connected' END AS status
       FROM users u
       LEFT JOIN connections mine ON mine.user_id = ?1 AND mine.peer_id = u.id
       LEFT JOIN connections theirs ON theirs.user_id = u.id AND theirs.peer_id = ?1
       WHERE u.id IN (SELECT peer_id FROM connections WHERE user_id = ?1 UNION SELECT user_id FROM connections WHERE peer_id = ?1)
       ORDER BY u.email`,
    )
    .bind(userId)
    .all<Omit<Connection, "shown"> & { shown: number }>();
  return results.map((r) => ({ ...r, shown: r.shown === 1 }));
}

/**
 * The user's side of a connection, in a colour none of their others has. With `answering`, only
 * while the peer's request still stands: accepting one just withdrawn mustn't turn into a new one.
 */
async function agree(db: D1Database, userId: string, peerId: string, answering: boolean): Promise<void> {
  const { results } = await db.prepare("SELECT color FROM connections WHERE user_id = ?").bind(userId).all<{ color: PaletteKey }>();
  if (results.length >= MAX_CONNECTIONS) throw new HttpError(409, `You can have at most ${MAX_CONNECTIONS} connections`);
  const used = new Set(results.map((r) => r.color));
  const color = COLORS.find((c) => !used.has(c)) ?? COLORS[results.length % COLORS.length];
  await db
    .prepare(
      `INSERT OR IGNORE INTO connections (user_id, peer_id, color, created_at)
       SELECT ?1, ?2, ?3, ?4 WHERE ?5 = 0 OR EXISTS (SELECT 1 FROM connections WHERE user_id = ?2 AND peer_id = ?1)`,
    )
    .bind(userId, peerId, color, Date.now(), answering ? 1 : 0)
    .run();
}

/** Asks the account with this email to connect, or accepts if it has already asked. */
export async function requestConnection(db: D1Database, user: User, email: string): Promise<void> {
  // Everyone signed in had the invite code, and signing up with it already tells whether an email
  // is taken, so a plain answer gives nothing away.
  const peer = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
  if (!peer) throw new HttpError(404, "No account uses that email");
  if (peer.id === user.id) throw new HttpError(400, "That's your own email");
  await agree(db, user.id, peer.id, false);
}

export async function acceptConnection(db: D1Database, userId: string, peerId: string): Promise<void> {
  await agree(db, userId, peerId, true);
}

/** Disconnects, declines or cancels: whichever rows there are between the two go. */
export async function removeConnection(db: D1Database, userId: string, peerId: string): Promise<void> {
  await db
    .prepare("DELETE FROM connections WHERE (user_id = ?1 AND peer_id = ?2) OR (user_id = ?2 AND peer_id = ?1)")
    .bind(userId, peerId)
    .run();
}

export async function updateConnection(db: D1Database, userId: string, patch: ConnectionPatch): Promise<void> {
  await db
    .prepare("UPDATE connections SET color = COALESCE(?, color), shown = COALESCE(?, shown) WHERE user_id = ? AND peer_id = ?")
    .bind(patch.color ?? null, patch.shown === undefined ? null : Number(patch.shown), userId, patch.user_id)
    .run();
}

// Users who are connected with ?1: both rows exist.
const CONNECTED = `SELECT theirs.user_id FROM connections theirs
  JOIN connections mine ON mine.user_id = theirs.peer_id AND mine.peer_id = theirs.user_id
  WHERE theirs.peer_id = ?1`;

// Clocks around the world are at most 26 hours apart, so an event can land up to two dates away.
const ZONE_DAYS = 2;

type OwnedRow = Record<string, unknown> & { user_id: string };

/**
 * Every connection's events overlapping [from, to], hidden ones' included (the app filters those, so
 * it can show them again offline). Times are floating, meaning the owner's clock wherever they are,
 * so timed events are converted to the viewer's.
 */
export async function sharedEvents(db: D1Database, viewer: User, from: string, to: string): Promise<SharedEvent[]> {
  const first = addDays(from, -ZONE_DAYS);
  const last = addDays(to, ZONE_DAYS);
  // One batch is one transaction, so a connection removed meanwhile is gone from all three or none.
  const [owners, events, exceptions] = await db.batch([
    db.prepare(`SELECT id, timezone FROM users WHERE id IN (${CONNECTED})`).bind(viewer.id),
    // A repeating event is expanded to find out: its exceptions can move an occurrence anywhere.
    db
      .prepare(
        `SELECT * FROM events WHERE user_id IN (${CONNECTED}) AND deleted_at IS NULL
           AND (rrule IS NOT NULL OR (start_date <= ?3 AND end_date >= ?2))`,
      )
      .bind(viewer.id, first, last),
    db.prepare(`SELECT * FROM event_exceptions WHERE user_id IN (${CONNECTED}) AND deleted_at IS NULL`).bind(viewer.id),
  ]);
  const ownedBy = (rows: unknown[], id: string) => (rows as OwnedRow[]).filter((r) => r.user_id === id);

  return (owners.results as { id: string; timezone: string }[]).flatMap((owner) =>
    occurrencesInRange(
      ownedBy(events.results, owner.id).map((r) => toRecord<"events">(r)),
      ownedBy(exceptions.results, owner.id).map((r) => toRecord<"event_exceptions">(r)),
      first,
      last,
    )
      .map((o): SharedEvent => {
        const local = (date: string, time: string | null) =>
          time === null ? { date, time } : convertTime(date, time, owner.timezone, viewer.timezone);
        const start = local(o.start_date, o.start_time);
        const end = local(o.end_date, o.end_time);
        return {
          id: `${o.event_id}:${o.occurrence_date}`,
          user_id: owner.id,
          title: o.title,
          notes: o.notes,
          all_day: o.all_day,
          start_date: start.date,
          start_time: start.time,
          end_date: end.date,
          end_time: end.time,
        };
      })
      .filter((e) => e.start_date <= to && e.end_date >= from)
      // Again: conversion moves timed events past all-day ones, which stay on their dates.
      .sort(compareOccurrences),
  );
}
