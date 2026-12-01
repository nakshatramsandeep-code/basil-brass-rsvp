import { getPool } from "@/db/client";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  let dbStatus: "ok" | "error" = "ok";
  try {
    await getPool().query("select 1");
  } catch {
    dbStatus = "error";
  }
  return json({
    ok: true,
    service: "basil-brass-rsvp",
    time: new Date().toISOString(),
    db: dbStatus,
    email_mode: (process.env.EMAIL_MODE ?? "log").toLowerCase() === "live" ? "live" : "log",
    llm: process.env.ANTHROPIC_API_KEY ? "enabled" : "regex-only",
  });
}
