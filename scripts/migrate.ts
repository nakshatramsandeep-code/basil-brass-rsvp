import "dotenv/config";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, getPool } from "../src/db/client";

async function main() {
  await migrate(db(), { migrationsFolder: "./drizzle" });
  console.log("migrations applied");
  await getPool().end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
