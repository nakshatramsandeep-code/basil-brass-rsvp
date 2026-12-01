import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

declare global {
  // eslint-disable-next-line no-var
  var __pool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalThis.__pool = new Pool({ connectionString: url, max: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
    globalThis.__pool.on("error", () => undefined);
  }
  return globalThis.__pool;
}

export const db = () => drizzle(getPool(), { schema });
export type Db = ReturnType<typeof db>;
export { schema };
