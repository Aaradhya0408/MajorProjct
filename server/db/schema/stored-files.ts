import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const bytea = customType<{
  data: Buffer;
  driverData: Buffer | Uint8Array;
}>({
  dataType() {
    return "bytea";
  },
  toDriver(value: Buffer): Buffer {
    return value;
  },
  fromDriver(value: Buffer | Uint8Array): Buffer {
    return Buffer.isBuffer(value) ? value : Buffer.from(value);
  },
});

export const storedFilesTable = pgTable(
  "tech_sponsor_stored_files",
  {
    objectPath: text("object_path").primaryKey(),
    contentType: text("content_type")
      .notNull()
      .default("application/octet-stream"),
    sizeBytes: integer("size_bytes").notNull(),
    data: bytea("data").notNull(),
    isStaging: boolean("is_staging").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    stagingCreatedIndex: index(
      "tech_sponsor_stored_files_staging_created_idx",
    ).on(table.isStaging, table.createdAt),
    validSize: check(
      "tech_sponsor_stored_files_size_range",
      sql`${table.sizeBytes} >= 1 AND ${table.sizeBytes} <= 5242880`,
    ),
  }),
);

export type StoredFileRecord = typeof storedFilesTable.$inferSelect;
