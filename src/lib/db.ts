import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { pgPool?: Pool; db?: Database };

export function getPool(): Pool {
  if (!globalForDb.pgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    globalForDb.pgPool = new Pool({ connectionString, max: 5 });
  }
  return globalForDb.pgPool;
}

export function getDb(): Database {
  globalForDb.db ??= drizzle(getPool(), { schema });
  return globalForDb.db;
}
