import { requireUser } from "../auth/session";
import { json } from "../http";
import { HttpError, type Router } from "../router";
import { StdNotConnectedError, StdUnavailableError, fetchStdDates } from "../services/std";
import { DateRange } from "./range";

export function registerStdRoutes(r: Router): void {
  r.get("/std/dates", async (c) => {
    const user = await requireUser(c);
    const { from, to } = DateRange.parse(Object.fromEntries(c.url.searchParams));
    try {
      return json({ events: await fetchStdDates(c.env, user.id, from, to) });
    } catch (err) {
      if (err instanceof StdNotConnectedError) return json({ connected: false, events: [] });
      if (err instanceof StdUnavailableError) throw new HttpError(502, "save-the-date is unavailable");
      throw err;
    }
  });
}
