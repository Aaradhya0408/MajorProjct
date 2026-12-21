import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzleNode } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import pg from "pg";
import * as schema from "./schema/index.ts";

const { Pool } = pg;

export type AppDatabase = ReturnType<typeof drizzleNode<typeof schema>>;

let dbInstance: AppDatabase;
let rawExecutor: (sqlText: string) => Promise<void>;

const databaseUrl = process.env.DATABASE_URL?.trim();

if (databaseUrl) {
  const pool = new Pool({ connectionString: databaseUrl });
  dbInstance = drizzleNode(pool, { schema });
  rawExecutor = async (sqlText: string) => {
    await pool.query(sqlText);
  };
} else {
  const dataDir = path.resolve(process.cwd(), ".data", "pgdata");
  fs.mkdirSync(dataDir, { recursive: true });
  const pglite = new PGlite(dataDir);
  dbInstance = drizzlePglite(pglite, { schema }) as unknown as AppDatabase;
  rawExecutor = async (sqlText: string) => {
    await pglite.exec(sqlText);
  };
}

export const db = dbInstance;
export { rawExecutor };
export * from "./schema/index.ts";
