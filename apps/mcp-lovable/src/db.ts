import mysql, { type Pool, type RowDataPacket, type ResultSetHeader } from "mysql2/promise";

let pool: Pool | null = null;

/** Strip SQLAlchemy driver suffixes so we can parse as a normal mysql URL. */
export function normalizeDatabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/^mysql\+aiomysql:/i, "mysql:")
    .replace(/^mysql\+pymysql:/i, "mysql:")
    .replace(/^mysql\+asyncmy:/i, "mysql:");
}

function poolConfigFromUrl(raw: string) {
  const url = new URL(normalizeDatabaseUrl(raw));
  if (url.protocol !== "mysql:") {
    throw new Error(`Unsupported DATABASE_URL protocol: ${url.protocol}`);
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, "").split("?")[0] || "");
  if (!database) {
    throw new Error("DATABASE_URL must include a database name");
  }
  return {
    host: url.hostname || "127.0.0.1",
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username || ""),
    password: decodeURIComponent(url.password || ""),
    database,
    waitForConnections: true,
    connectionLimit: 5,
    enableKeepAlive: true,
    charset: "utf8mb4",
  };
}

export function getPool(): Pool {
  if (pool) return pool;
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) {
    throw new Error("DATABASE_URL is required");
  }
  pool = mysql.createPool(poolConfigFromUrl(raw));
  return pool;
}

/**
 * Run a read-only query. Forces SESSION TRANSACTION READ ONLY and rejects
 * any SQL that looks like a mutation.
 */
export async function queryReadonly<T extends RowDataPacket[]>(
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  const trimmed = sql.trim();
  if (/^\s*(insert|update|delete|drop|alter|create|truncate|replace|grant|revoke|call|lock|unlock)\b/i.test(trimmed)) {
    throw new Error("Only SELECT / SHOW / DESCRIBE queries are allowed");
  }
  if (/\b(into\s+outfile|load\s+data|for\s+update)\b/i.test(trimmed)) {
    throw new Error("Query contains forbidden clauses");
  }

  const p = getPool();
  const conn = await p.getConnection();
  try {
    await conn.query("SET SESSION TRANSACTION READ ONLY");
    await conn.beginTransaction();
    try {
      const [rows] = await conn.query<T>(sql, params);
      await conn.rollback();
      return rows;
    } catch (err) {
      await conn.rollback();
      throw err;
    }
  } finally {
    conn.release();
  }
}

export async function pingDb(): Promise<boolean> {
  try {
    await queryReadonly<RowDataPacket[]>("SELECT 1 AS ok");
    return true;
  } catch {
    return false;
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export type { RowDataPacket, ResultSetHeader };
