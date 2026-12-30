import { ConnectBody, ConnectionPatch, ConnectionRef } from "../../shared/connections";
import { requireUser } from "../auth/session";
import { json, parseJson } from "../http";
import { HttpError, type Router } from "../router";
import {
  acceptConnection,
  listConnections,
  removeConnection,
  requestConnection,
  sharedEvents,
  updateConnection,
} from "../services/connections";
import { DateRange } from "./range";

// Every change answers with the whole list, which the app puts in place of its own.
export function registerConnectionRoutes(r: Router): void {
  r.get("/connections", async (c) => {
    const user = await requireUser(c);
    return json({ connections: await listConnections(c.env.DB, user.id) });
  });

  r.post("/connections", async (c) => {
    const user = await requireUser(c);
    const { email } = await parseJson(c.req, ConnectBody);
    await requestConnection(c.env.DB, user, email);
    return json({ connections: await listConnections(c.env.DB, user.id) });
  });

  r.patch("/connections", async (c) => {
    const user = await requireUser(c);
    await updateConnection(c.env.DB, user.id, await parseJson(c.req, ConnectionPatch));
    return json({ connections: await listConnections(c.env.DB, user.id) });
  });

  r.post("/connections/accept", async (c) => {
    const user = await requireUser(c);
    const { user_id } = await parseJson(c.req, ConnectionRef);
    await acceptConnection(c.env.DB, user.id, user_id);
    const connections = await listConnections(c.env.DB, user.id);
    if (!connections.some((p) => p.user_id === user_id && p.status === "connected")) {
      throw new HttpError(404, "That request was withdrawn");
    }
    return json({ connections });
  });

  r.post("/connections/remove", async (c) => {
    const user = await requireUser(c);
    const { user_id } = await parseJson(c.req, ConnectionRef);
    await removeConnection(c.env.DB, user.id, user_id);
    return json({ connections: await listConnections(c.env.DB, user.id) });
  });

  r.get("/connections/events", async (c) => {
    const user = await requireUser(c);
    const { from, to } = DateRange.parse(Object.fromEntries(c.url.searchParams));
    return json({ events: await sharedEvents(c.env.DB, user, from, to) });
  });
}
