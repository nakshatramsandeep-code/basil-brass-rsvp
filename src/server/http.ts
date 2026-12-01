import { NextResponse } from "next/server";

export const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wrap a handler: structured JSON for unexpected errors, never leaks internals or secrets. */
export function safe<C = unknown>(h: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await h(req, ctx);
    } catch (e) {
      const msg = (e as Error)?.message ?? "";
      console.error("handler error:", req.method, new URL(req.url).pathname, msg.replace(/postgres(ql)?:\/\/\S+/g, "[redacted]"));
      if (/DATABASE_URL|ECONN|ENOTFOUND|timeout|connection/i.test(msg)) return fail(503, "The database is temporarily unavailable. Please retry in a moment.");
      return fail(500, "Unexpected server error. The request was not completed; please retry.");
    }
  };
}

export const MAX_BODY = 2 * 1024 * 1024;

export function tooLarge(req: Request): boolean {
  const n = Number(req.headers.get("content-length") ?? "0");
  return Number.isFinite(n) && n > MAX_BODY + 4096;
}

export function isCronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const h = req.headers.get("x-cron-secret") ?? "";
  const a = req.headers.get("authorization") ?? "";
  return h === secret || a === `Bearer ${secret}`;
}
