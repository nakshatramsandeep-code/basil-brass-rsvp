import { fail, json, safe } from "@/server/http";
import { getEventDetail } from "@/server/service";

export const dynamic = "force-dynamic";

export const GET = safe(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const d = await getEventDetail(decodeURIComponent(id));
  if (!d) return fail(404, `Event "${id}" was not found.`);
  return json({ ok: true, ...d });
});
