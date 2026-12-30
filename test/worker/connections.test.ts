import { describe, expect, it } from "vitest";
import type { Connection, SharedEvent } from "../../shared/connections";
import { cookieHeader, jsonRequest, registerAndLogin, request } from "./helpers";

let seq = 0;
async function signUp(name: string, timezone = "America/Los_Angeles") {
  const { cookie, user } = await registerAndLogin(`${name}${++seq}@example.com`);
  await jsonRequest("/settings", "PATCH", { timezone }, cookie);
  return { cookie, id: user.id, email: user.email };
}
type Account = Awaited<ReturnType<typeof signUp>>;

const id = () => crypto.randomUUID();

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: id(),
    title: "Dentist",
    notes: "Bring forms",
    color: "red",
    all_day: false,
    start_date: "2026-09-10",
    start_time: "15:00",
    end_date: "2026-09-10",
    end_time: "16:00",
    rrule: null,
    ...overrides,
  };
}

async function write(who: Account, entity: string, record: Record<string, unknown>, action = "upsert") {
  const res = await jsonRequest("/mutations", "POST", { mutations: [{ op_id: id(), entity, action, record }] }, who.cookie);
  expect(((await res.json()) as { results: { status: string }[] }).results[0].status).toBe("applied");
}

async function connections(who: Account): Promise<Connection[]> {
  const res = await request("/connections", { headers: cookieHeader(who.cookie) });
  expect(res.status).toBe(200);
  return ((await res.json()) as { connections: Connection[] }).connections;
}

const ask = (from: Account, email: string) => jsonRequest("/connections", "POST", { email }, from.cookie);
const accept = (who: Account, peer: Account) => jsonRequest("/connections/accept", "POST", { user_id: peer.id }, who.cookie);
const remove = (who: Account, peer: Account) => jsonRequest("/connections/remove", "POST", { user_id: peer.id }, who.cookie);

async function connect(a: Account, b: Account) {
  expect((await ask(a, b.email)).status).toBe(200);
  expect((await accept(b, a)).status).toBe(200);
}

async function shared(who: Account, from = "2026-09-01", to = "2026-09-30"): Promise<SharedEvent[]> {
  const res = await request(`/connections/events?from=${from}&to=${to}`, { headers: cookieHeader(who.cookie) });
  expect(res.status).toBe(200);
  return ((await res.json()) as { events: SharedEvent[] }).events;
}

describe("connections", () => {
  it("requires a session everywhere", async () => {
    expect((await request("/connections")).status).toBe(401);
    expect((await request("/connections/events?from=2026-09-01&to=2026-09-30")).status).toBe(401);
    expect((await jsonRequest("/connections", "POST", { email: "a@example.com" })).status).toBe(401);
    expect((await jsonRequest("/connections", "PATCH", { user_id: id(), shown: false })).status).toBe(401);
    expect((await jsonRequest("/connections/accept", "POST", { user_id: id() })).status).toBe(401);
    expect((await jsonRequest("/connections/remove", "POST", { user_id: id() })).status).toBe(401);
  });

  it("goes from a request to a connection, and shares nothing until it's accepted", async () => {
    const [ann, bob] = [await signUp("ann"), await signUp("bob")];
    await write(ann, "events", event({ title: "Ann's" }));
    await write(bob, "events", event({ title: "Bob's" }));

    // However the address is typed.
    expect((await ask(ann, `  ${bob.email.toUpperCase()} `)).status).toBe(200);
    expect(await connections(ann)).toMatchObject([{ user_id: bob.id, email: bob.email, status: "outgoing" }]);
    expect(await connections(bob)).toMatchObject([{ user_id: ann.id, email: ann.email, status: "incoming" }]);
    expect(await shared(ann)).toEqual([]);
    expect(await shared(bob)).toEqual([]);

    expect((await accept(bob, ann)).status).toBe(200);
    expect(await connections(ann)).toMatchObject([{ user_id: bob.id, status: "connected", shown: true }]);
    expect(await connections(bob)).toMatchObject([{ user_id: ann.id, status: "connected", shown: true }]);
    expect((await shared(ann)).map((e) => [e.user_id, e.title])).toEqual([[bob.id, "Bob's"]]);
    expect((await shared(bob)).map((e) => [e.user_id, e.title])).toEqual([[ann.id, "Ann's"]]);
  });

  it("can't be accepted by the one who asked, nor without a request", async () => {
    const [ann, bob] = [await signUp("ann"), await signUp("bob")];
    await write(bob, "events", event());
    expect((await accept(ann, bob)).status).toBe(404);
    expect(await connections(ann)).toEqual([]);

    await ask(ann, bob.email);
    expect((await accept(ann, bob)).status).toBe(404);
    expect(await connections(ann)).toMatchObject([{ status: "outgoing" }]);
    expect(await shared(ann)).toEqual([]);

    // Withdrawn before it was answered: accepting doesn't turn into a request back.
    await remove(ann, bob);
    expect((await accept(bob, ann)).status).toBe(404);
    expect(await connections(bob)).toEqual([]);
    expect(await connections(ann)).toEqual([]);
  });

  it("connects two people who asked each other", async () => {
    const [ann, bob] = [await signUp("ann"), await signUp("bob")];
    await ask(ann, bob.email);
    await ask(bob, ann.email);
    expect(await connections(ann)).toMatchObject([{ user_id: bob.id, status: "connected" }]);
  });

  it("refuses unknown emails, one's own, and bad input", async () => {
    const ann = await signUp("ann");
    expect((await ask(ann, "nobody@example.com")).status).toBe(404);
    expect((await ask(ann, ann.email)).status).toBe(400);
    expect((await ask(ann, "not an email")).status).toBe(400);
    expect((await jsonRequest("/connections", "PATCH", { user_id: id(), color: "plaid" }, ann.cookie)).status).toBe(400);
    expect(await connections(ann)).toEqual([]);
  });

  it("stops sharing both ways when either side disconnects", async () => {
    const [ann, bob] = [await signUp("ann"), await signUp("bob")];
    await write(ann, "events", event());
    await write(bob, "events", event());
    await connect(ann, bob);
    expect((await remove(bob, ann)).status).toBe(200);
    for (const who of [ann, bob]) {
      expect(await connections(who)).toEqual([]);
      expect(await shared(who)).toEqual([]);
    }
  });

  it("keeps color and visibility to the one who set them, with a color of its own for each", async () => {
    const [ann, bob, cat] = [await signUp("ann"), await signUp("bob"), await signUp("cat")];
    await connect(ann, bob);
    await connect(ann, cat);
    const [b, c] = await connections(ann);
    expect(b.color).not.toBe(c.color);
    const before = await connections(bob);

    const res = await jsonRequest("/connections", "PATCH", { user_id: bob.id, shown: false }, ann.cookie);
    expect(res.status).toBe(200);
    await jsonRequest("/connections", "PATCH", { user_id: bob.id, color: "yellow" }, ann.cookie);
    expect((await connections(ann))[0]).toMatchObject({ user_id: bob.id, color: "yellow", shown: false });
    expect(await connections(bob)).toEqual(before);
  });
});

describe("GET /connections/events", () => {
  it("shares events only, and not a third person's", async () => {
    const [ann, bob, cat] = [await signUp("ann"), await signUp("bob"), await signUp("cat")];
    await connect(ann, bob);
    await connect(bob, cat);
    await write(cat, "events", event({ title: "Cat's" }));
    const list = id();
    await write(bob, "lists", { id: list, name: "Private", color: "blue", sort_order: 0 });
    await write(bob, "items", { id: id(), list_id: list, title: "To-do", notes: "", due_date: "2026-09-10", due_time: null, completed_at: null });
    const deleted = event({ title: "Deleted" });
    await write(bob, "events", deleted);
    await write(bob, "events", { id: deleted.id }, "delete");
    const mine = event({ title: "Bob's" });
    await write(bob, "events", mine);

    expect(await shared(ann)).toEqual([
      {
        id: `${mine.id}:2026-09-10`,
        user_id: bob.id,
        title: "Bob's",
        notes: "Bring forms",
        all_day: false,
        start_date: "2026-09-10",
        start_time: "15:00",
        end_date: "2026-09-10",
        end_time: "16:00",
      },
    ]);
  });

  it("expands repeating events with their exceptions, and leaves out what's outside the range", async () => {
    const [ann, bob] = [await signUp("ann"), await signUp("bob")];
    await connect(ann, bob);
    const weekly = event({ title: "Class", start_date: "2026-08-06", end_date: "2026-08-06", rrule: "FREQ=WEEKLY;BYDAY=TH" });
    await write(bob, "events", weekly);
    await write(bob, "events", event({ title: "October", start_date: "2026-10-01", end_date: "2026-10-01" }));
    await write(bob, "events", event({ title: "Trip", all_day: true, start_time: null, end_time: null, start_date: "2026-08-28", end_date: "2026-09-02" }));
    const blank = { title: null, notes: null, color: null, all_day: null, start_date: null, start_time: null, end_date: null, end_time: null };
    await write(bob, "event_exceptions", { id: id(), event_id: weekly.id, occurrence_date: "2026-09-10", cancelled: true, ...blank });
    await write(bob, "event_exceptions", { id: id(), event_id: weekly.id, occurrence_date: "2026-09-17", cancelled: false, ...blank, title: "Exam" });

    expect((await shared(ann)).map((e) => [e.start_date, e.title])).toEqual([
      ["2026-08-28", "Trip"],
      ["2026-09-03", "Class"],
      ["2026-09-17", "Exam"],
      ["2026-09-24", "Class"],
    ]);
  });

  it("converts timed events to the viewer's timezone, over the edges of the range too", async () => {
    const [ann, bob] = [await signUp("ann", "America/Los_Angeles"), await signUp("bob", "Asia/Tokyo")];
    await connect(ann, bob);
    // 09:00 on the 1st in Tokyo is 17:00 the day before in Los Angeles.
    await write(bob, "events", event({ title: "Breakfast", start_date: "2026-09-01", end_date: "2026-09-01", start_time: "09:00", end_time: "10:00" }));
    await write(bob, "events", event({ title: "Holiday", all_day: true, start_time: null, end_time: null, start_date: "2026-09-01", end_date: "2026-09-01" }));

    expect((await shared(ann, "2026-08-31", "2026-08-31")).map((e) => [e.title, e.start_date, e.start_time, e.end_time])).toEqual([
      ["Breakfast", "2026-08-31", "17:00", "18:00"],
    ]);
    // An all-day event is a date, the same one everywhere.
    expect((await shared(ann, "2026-09-01", "2026-09-01")).map((e) => e.title)).toEqual(["Holiday"]);
  });

  it("validates the range", async () => {
    const ann = await signUp("ann");
    for (const q of ["", "?from=2026-09-30&to=2026-09-01", "?from=2026-01-01&to=2028-01-01"]) {
      expect((await request(`/connections/events${q}`, { headers: cookieHeader(ann.cookie) })).status, q).toBe(400);
    }
  });
});
