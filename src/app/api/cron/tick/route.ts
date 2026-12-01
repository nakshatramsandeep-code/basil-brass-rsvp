import { isCronAuthorized, json, safe } from "@/server/http";
import { tick } from "@/server/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Idempotent scheduler tick. Safe to call publicly (it only performs work that is already due, and the
 * outbox dedupes), so external pingers need no secret. A `now` override is honoured ONLY with the CRON_SECRET
 * (used by the e2e script to time-travel past reminder gaps).
 */
const run = safe(async (req: Request) => {
  let now = new Date();
  const o = new URL(req.url).searchParams.get("now");
  if (o && isCronAuthorized(req)) {
    const d = new Date(o);
    if (!Number.isNaN(d.getTime())) now = d;
  }
  return json({ ok: true, ...(await tick(now)) });
});
export const GET = run;
export const POST = run;
