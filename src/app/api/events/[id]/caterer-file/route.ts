import { buildCatererWorkbook } from "@/lib/final-email";
import { fail, safe } from "@/server/http";
import { loadEvent, buildFinalInput } from "@/server/state";

export const dynamic = "force-dynamic";

/** Host-facing only: this file is attached to the host's email; the system never emails a caterer. */
export const GET = safe(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const s = await loadEvent(decodeURIComponent(id));
  if (!s) return fail(404, `Event "${id}" was not found.`);
  if (s.event.status !== "CLOSED") return fail(409, "The caterer file is available once the RSVP window has closed.", { closes_at: s.event.closesAt.toISOString() });
  const buf = await buildCatererWorkbook(buildFinalInput(s.event, s.rows));
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="caterer_${s.event.eventId.replace(/[^A-Za-z0-9_-]/g, "_")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
