import type { RowDataPacket } from "../db.js";
import { queryReadonly } from "../db.js";
import { isBlockedSampleTable, sanitizeRow } from "../sanitize.js";

type ColRow = RowDataPacket & {
  TABLE_NAME: string;
  COLUMN_NAME: string;
  DATA_TYPE: string;
  COLUMN_TYPE: string;
  IS_NULLABLE: string;
  COLUMN_KEY: string;
  COLUMN_DEFAULT: string | null;
  EXTRA: string;
};

type KeyRow = RowDataPacket & {
  TABLE_NAME: string;
  COLUMN_NAME: string;
  CONSTRAINT_NAME: string;
  REFERENCED_TABLE_NAME: string | null;
  REFERENCED_COLUMN_NAME: string | null;
};

export async function getDatabaseSchema() {
  const columns = await queryReadonly<ColRow[]>(
    `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, COLUMN_DEFAULT, EXTRA
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
     ORDER BY TABLE_NAME, ORDINAL_POSITION`,
  );

  const keys = await queryReadonly<KeyRow[]>(
    `SELECT TABLE_NAME, COLUMN_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
     FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE()`,
  );

  const tables = new Map<
    string,
    {
      name: string;
      columns: Array<Record<string, unknown>>;
      primary_keys: string[];
      foreign_keys: Array<Record<string, unknown>>;
    }
  >();

  for (const col of columns) {
    let t = tables.get(col.TABLE_NAME);
    if (!t) {
      t = { name: col.TABLE_NAME, columns: [], primary_keys: [], foreign_keys: [] };
      tables.set(col.TABLE_NAME, t);
    }
    t.columns.push({
      name: col.COLUMN_NAME,
      data_type: col.DATA_TYPE,
      column_type: col.COLUMN_TYPE,
      nullable: col.IS_NULLABLE === "YES",
      key: col.COLUMN_KEY || null,
      default: col.COLUMN_DEFAULT,
      extra: col.EXTRA || null,
    });
    if (col.COLUMN_KEY === "PRI") {
      t.primary_keys.push(col.COLUMN_NAME);
    }
  }

  for (const k of keys) {
    if (!k.REFERENCED_TABLE_NAME) continue;
    const t = tables.get(k.TABLE_NAME);
    if (!t) continue;
    t.foreign_keys.push({
      column: k.COLUMN_NAME,
      constraint: k.CONSTRAINT_NAME,
      references_table: k.REFERENCED_TABLE_NAME,
      references_column: k.REFERENCED_COLUMN_NAME,
    });
  }

  const list = [...tables.values()].sort((a, b) => a.name.localeCompare(b.name));
  return {
    engine: "mysql",
    table_count: list.length,
    tables: list,
    read_only: true,
  };
}

export async function getSampleData(tableName: string, limit = 5) {
  const name = tableName.trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid table_name");
  }
  if (isBlockedSampleTable(name)) {
    throw new Error(
      `Sampling table "${name}" is blocked for safety (auth/billing/PII). Use get_database_schema for column names only.`,
    );
  }

  const safeLimit = Math.max(1, Math.min(Number(limit) || 5, 20));

  const exists = await queryReadonly<RowDataPacket[]>(
    `SELECT 1 AS ok FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1`,
    [name],
  );
  if (!exists.length) {
    throw new Error(`Unknown table: ${name}`);
  }

  // Identifier validated above — still quote with backticks.
  const rows = await queryReadonly<RowDataPacket[]>(`SELECT * FROM \`${name}\` LIMIT ${safeLimit}`);
  return {
    table_name: name,
    limit: safeLimit,
    row_count: rows.length,
    rows: rows.map((r) => sanitizeRow(r as Record<string, unknown>)),
    sanitized: true,
    read_only: true,
  };
}
