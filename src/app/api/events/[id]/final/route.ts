import { fail, json, safe } from "@/server/http";
import { getEventDetail } from "@/server/service";

export const dynamic = "force-dynamic";

export const GET = safe(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const d = await getEventDetail(decodeURIComponent(id));
  if (!d) return fail(404, `Event "${id}" was not found.`);
  if (d.event.status !== "CLOSED") return fail(409, "The RSVP window is still open; the final email is available once the event is closed.", { status: d.event.status, closes_at: d.event.closes_at });
  return json({
    ok: true,
    event_id: d.event.event_id,
    status: d.event.status,
    to: d.event.host_email,
    subject: d.final_email.subject,
    body: d.final_email.body, // exact graded format (one line per guest)
    email_body: d.final_email.email_body, // what is actually emailed to the host
    attachments: [`caterer_${d.event.event_id}.xlsx`, `attendance_${d.event.event_id}.xlsx`],
    notes: d.final_email.notes,
    email_status: d.final_email_status,
    total_headcount: d.totals.headcount,
  });
});
