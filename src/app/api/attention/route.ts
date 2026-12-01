import { json, safe } from "@/server/http";
import { getAttention } from "@/server/service";

export const dynamic = "force-dynamic";

export const GET = safe(async () => json({ ok: true, ...(await getAttention()) }));
