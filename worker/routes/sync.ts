import { MutationBatch, type MutationResult } from "../../shared/entities";
import { requireUser } from "../auth/session";
import { json, parseJson } from "../http";
import { HttpError, type Router } from "../router";
import { applyMutation, applyMutations, pruneAppliedOps, readSince } from "../services/records";

export function registerSyncRoutes(r: Router): void {
  r.get("/sync", async (c) => {
    const user = await requireUser(c);
    const since = Number(c.url.searchParams.get("since") ?? "0");
    if (!Number.isInteger(since) || since < 0) throw new HttpError(400, "Bad since");
    return json(await readSince(c.env.DB, user.id, since));
  });

  // Applied in order, so a later op sees the earlier ones (an item after its list). The usual case,
  // where every op applies, is one batch: two D1 round trips however long an offline queue got.
  r.post("/mutations", async (c) => {
    const user = await requireUser(c);
    const { mutations } = await parseJson(c.req, MutationBatch);
    let now = Date.now();
    const batch = await applyMutations(c.env.DB, user.id, mutations, now);
    const results: MutationResult[] = batch.applied ? batch.results : [];
    // A batch with a rejection wrote nothing: each op is then applied on its own, so one bad op
    // doesn't hold back the rest.
    if (!batch.applied) {
      for (const m of mutations) {
        // Each op gets a later timestamp than the one before, even within a millisecond: items
        // without a position sort by created_at, and equal stamps left them to their random ids.
        now = Math.max(Date.now(), now + 1);
        results.push(await applyMutation(c.env.DB, user.id, m, now));
      }
    }
    c.exec.waitUntil(pruneAppliedOps(c.env.DB));
    return json({ results });
  });
}
