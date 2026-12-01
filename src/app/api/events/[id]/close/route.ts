import { fail, json, safe } from "@/server/http";
import { forceClose } from "@/server/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** DEMO / TESTING HELPER - closes the RSVP window now. Uses the same code path as the natural close. */
export const POST = safe(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const eventId = decodeURIComponent(id);
  const r = await forceClose(eventId);
  if (!r) return fail(404, `Event "${eventId}" was not found.`);
  return json({ ok: true, event_id: eventId, closed: r.closed, already_closed: r.alreadyClosed, note: "Demo/testing helper: same close path as the natural window close." });
});
