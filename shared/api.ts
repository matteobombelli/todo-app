import { z } from "zod";
import { isTime, isTimeZone } from "./dates";

export const API_PREFIX = "/api";

// Also the users.timezone column default in migrations/0001_init.sql.
export const DEFAULT_TIMEZONE = "America/Los_Angeles";

export const Email = z.string().trim().toLowerCase().pipe(z.email());
const Password = z.string().min(8).max(200);

// Body types are the wire (input) shape, i.e. what a client sends.
// timezone is the device's, so reminders match the clock the app shows; a zone this runtime doesn't
// know falls back to the default instead of failing the signup.
export const RegisterBody = z.object({
  email: Email,
  password: Password,
  inviteCode: z.string().min(1),
  timezone: z.string().refine(isTimeZone).optional().catch(undefined),
});
export type RegisterBody = z.input<typeof RegisterBody>;

export const LoginBody = z.object({ email: Email, password: z.string().min(1).max(200) });
export type LoginBody = z.input<typeof LoginBody>;

// Lead times offered for timed-event reminders, in minutes before the start.
export const EVENT_REMINDER_MINUTES = [0, 5, 10, 15, 30, 60] as const;

// When items due on a date with no time notify, and the Settings choices; null turns them off.
// The default is also the users.item_reminder_time column default (migrations/0005).
export const DEFAULT_ITEM_REMINDER_TIME = "09:00";
export const ITEM_REMINDER_TIMES = ["06:00", "07:00", "08:00", "09:00", "10:00", "12:00", "18:00", "20:00"] as const;

// When the evening nudge for goals not logged today goes out; null turns it off. The default is
// also the users.goal_reminder_time column default (migrations/0007).
export const DEFAULT_GOAL_REMINDER_TIME = "20:00";
export const GOAL_REMINDER_TIMES = ["18:00", "19:00", "20:00", "21:00", "22:00"] as const;

export const SettingsBody = z
  .object({
    timezone: z.string().refine(isTimeZone, "Unknown timezone").optional(),
    event_reminder_minutes: z
      .number()
      .refine((n) => (EVENT_REMINDER_MINUTES as readonly number[]).includes(n), "Unsupported reminder time")
      .optional(),
    item_reminder_time: z.string().refine(isTime, "Expected HH:MM").nullable().optional(),
    goal_reminder_time: z.string().refine(isTime, "Expected HH:MM").nullable().optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), "Nothing to update");
export type SettingsBody = z.input<typeof SettingsBody>;

export interface User {
  id: string;
  email: string;
  timezone: string;
  event_reminder_minutes: number;
  item_reminder_time: string | null;
  goal_reminder_time: string | null;
}

export const PushSubscriptionBody = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2048),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(200) }),
});
export type PushSubscriptionBody = z.input<typeof PushSubscriptionBody>;

export const PushUnsubscribeBody = z.object({ endpoint: z.string().max(2048) });
export type PushUnsubscribeBody = z.input<typeof PushUnsubscribeBody>;
