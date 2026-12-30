import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import type { Fields } from "../shared/entities";
import { expect, seed, signUp, test, today, type Account } from "./fixtures";

function event(title: string, date: string, extra: Partial<Fields<"events">> = {}): Fields<"events"> {
  return { id: randomUUID(), title, notes: "", color: "red", all_day: false, start_date: date, start_time: "10:00", end_date: date, end_time: "11:00", rrule: null, ...extra };
}

/** Another person, signed in on a browser of their own. */
async function person(browser: Browser): Promise<{ page: Page; account: Account }> {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  return { page, account: await signUp(page) };
}

/** Connects the two over the API, as already accepted. */
async function connect(a: Page, b: Page, bEmail: string): Promise<void> {
  expect((await a.request.post("/api/connections", { data: { email: bEmail } })).ok()).toBe(true);
  const { connections } = (await (await b.request.get("/api/connections")).json()) as { connections: { user_id: string }[] };
  expect((await b.request.post("/api/connections/accept", { data: { user_id: connections[0].user_id } })).ok()).toBe(true);
}

const agendaOf = (page: Page) => page.getByRole("region", { name: /^Agenda for/ });

test.describe("connections", () => {
  test("ask, accept, see each other's events, hide them, disconnect", async ({ page, account, browser }) => {
    const other = await person(browser);
    const day = await today(page);
    await seed(page.request, "events", [event("My meeting", day)]);
    await seed(other.page.request, "events", [event("Their dentist", day, { notes: "Bring forms" })]);

    await page.goto("/calendar?view=month");
    await page.getByRole("button", { name: "Connections" }).click();
    const mine = page.getByRole("dialog", { name: "Connections" });
    await mine.getByLabel("Email").fill("nobody@example.test");
    await mine.getByRole("button", { name: "Send Request" }).click();
    await expect(mine.getByRole("alert")).toHaveText("No account uses that email");
    await mine.getByLabel("Email").fill(other.account.email);
    await mine.getByRole("button", { name: "Send Request" }).click();
    await expect(mine.getByRole("region", { name: "Waiting for an answer" })).toContainText(other.account.email);
    await expect(mine.getByRole("alert")).toHaveCount(0);
    await mine.getByRole("button", { name: "Close" }).click();

    await other.page.goto("/calendar?view=month");
    await other.page.getByRole("button", { name: "Connections, 1 request" }).click();
    const theirs = other.page.getByRole("dialog", { name: "Connections" });
    await expect(agendaOf(other.page).getByText("My meeting")).toHaveCount(0);
    await theirs.getByRole("button", { name: `Accept ${account.email}` }).click();
    await expect(theirs.getByRole("region", { name: "Connected" })).toContainText(account.email);
    await theirs.getByRole("button", { name: "Close" }).click();
    await expect(agendaOf(other.page).getByText("My meeting")).toBeVisible();

    // The one who asked hears of it on coming back to the app.
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    const agenda = agendaOf(page);
    await expect(agenda.getByRole("heading", { name: other.account.email.split("@")[0] })).toBeVisible();
    await agenda.getByRole("button", { name: /^Their dentist/ }).click();
    const sheet = page.getByRole("dialog", { name: "Their dentist" });
    await expect(sheet).toContainText("Bring forms");
    await expect(sheet).toContainText(other.account.email);
    await expect(sheet.getByRole("button")).toHaveCount(1); // Close: nothing to edit or delete.
    await sheet.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: "Connections" }).click();
    await mine.getByRole("switch", { name: `Show ${other.account.email}` }).click();
    await expect(agenda.getByText("Their dentist")).toHaveCount(0);
    await expect(agenda.getByText("My meeting")).toHaveCount(1);
    await mine.getByRole("switch", { name: `Show ${other.account.email}` }).click();
    await expect(agenda.getByText("Their dentist")).toHaveCount(1);

    await mine.getByRole("button", { name: `Actions for ${other.account.email}` }).click();
    await page.getByRole("menuitem", { name: "Remove Connection" }).click();
    await page.getByRole("dialog", { name: "Remove connection?" }).getByRole("button", { name: "Remove" }).click();
    await expect(mine.getByRole("region", { name: "Connected" })).toHaveCount(0);
    await expect(agenda.getByText("Their dentist")).toHaveCount(0);
    await other.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(agendaOf(other.page).getByText("My meeting")).toHaveCount(0);
    await other.page.context().close();
  });

  test("their events show in the week and day grids, and stay there offline", async ({ page, account, browser, context }) => {
    const other = await person(browser);
    const day = await today(page);
    await seed(other.page.request, "events", [
      event("Their lunch", day),
      event("Their trip", day, { all_day: true, start_time: null, end_time: null }),
    ]);
    await connect(page, other.page, other.account.email);

    await page.goto("/calendar?view=day");
    const grid = page.locator(".period:not([inert])");
    await expect(grid.locator(".tgrid__block.peer-event")).toContainText("Their lunch");
    await expect(grid.locator(".tgrid__bar.peer-event")).toContainText("Their trip");
    await grid.locator(".tgrid__bar.peer-event").click();
    await expect(page.getByRole("dialog", { name: "Their trip" })).toContainText(other.account.email);
    await page.keyboard.press("Escape");
    await page.getByRole("radio", { name: "Week" }).click();
    await expect(grid.locator(".tgrid__block.peer-event")).toContainText("Their lunch");

    await context.setOffline(true);
    await page.getByRole("radio", { name: "Day" }).click();
    await expect(grid.locator(".tgrid__block.peer-event")).toContainText("Their lunch");
    await context.setOffline(false);
    await other.page.context().close();
    void account;
  });
});
