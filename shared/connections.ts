import { z } from "zod";
import { Email } from "./api";
import { PALETTE_KEYS, type PaletteKey } from "./palette";

/** Another user this one is connected with, or has a request to or from. */
export interface Connection {
  user_id: string;
  email: string;
  /** incoming: they asked and are waiting on this user; outgoing: the other way round. */
  status: "connected" | "incoming" | "outgoing";
  /** How their events look on this user's calendar. */
  color: PaletteKey;
  shown: boolean;
}

/** One occurrence of a connection's event, read-only, in the viewer's timezone. */
export interface SharedEvent {
  id: string;
  /** Whose it is: a Connection's user_id. */
  user_id: string;
  title: string;
  notes: string;
  all_day: boolean;
  start_date: string;
  start_time: string | null;
  end_date: string;
  end_time: string | null;
}

export const ConnectBody = z.object({ email: Email });
export type ConnectBody = z.input<typeof ConnectBody>;

export const ConnectionRef = z.object({ user_id: z.uuid() });
export type ConnectionRef = z.input<typeof ConnectionRef>;

export const ConnectionPatch = ConnectionRef.extend({
  color: z.enum(PALETTE_KEYS).optional(),
  shown: z.boolean().optional(),
});
export type ConnectionPatch = z.input<typeof ConnectionPatch>;

/** What a connection is called where there's no room for the whole address. */
export function connectionName(c: Connection): string {
  return c.email.split("@")[0];
}
