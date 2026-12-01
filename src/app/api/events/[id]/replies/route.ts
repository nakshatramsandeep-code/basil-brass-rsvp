import { z } from "zod";
import { fail, json, safe } from "@/server/http";
import { processReply, tick } from "@/server/service";
import { processOutbox } from "@/server/outbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({
  from: z.string().trim().min(3).max(320),
  body: z.string().max(20000),
  received_at: z.string().datetime({ offset: true }).optional(),
});

/** Simulate/ingest a guest reply through the exact same pipeline as the inbound webhook. */
export const POST = safe(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const raw = await req.json().catch(() => null);
  const parsed = Body.safeParse(raw);
  if (!parsed.success)
    return fail(400, "Invalid body. Expected JSON {from: string, body: string, received_at?: ISO-8601 datetime}.", { issues: parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) });
  const eventId = decodeURIComponent(id);
  const r = await processReply({ eventId, from: parsed.data.from, body: parsed.data.body, receivedAt: parsed.data.received_at ? new Date(parsed.data.received_at) : undefined });
  if (!r) return fail(404, `Event "${eventId}" was not found.`);
  if (r.outcome === "UNMATCHED") return fail(422, `No guest of event ${eventId} has the email address "${parsed.data.from}". The reply was logged but not applied.`, { outcome: r.outcome });
  await processOutbox(15_000);
  void tick;
  return json({ ok: true, outcome: r.outcome, guest_id: r.guestId, state: r.state, parsed: r.parsed });
});
