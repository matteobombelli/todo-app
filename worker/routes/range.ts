import { z } from "zod";
import { daysBetween } from "../../shared/dates";
import { DateStr } from "../../shared/entities";

/** The ?from&to of the routes that answer with a stretch of calendar. */
export const DateRange = z
  .object({ from: DateStr, to: DateStr })
  .refine((r) => r.from <= r.to && daysBetween(r.from, r.to) <= 400, "from..to must be ordered and at most 400 days");
