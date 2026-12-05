import { bigint, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { filePurpose, fileStatus, virusScanStatus } from './enums';
import { users } from './identity';

/**
 * Two-phase uploads to private R2 storage (PRD §8.7). Nothing is served until
 * status = READY and virusScanStatus = CLEAN.
 */
export const files = pgTable(
  'files',
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerUserId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: filePurpose().notNull(),
    filename: text().notNull(),
    declaredContentType: text().notNull(),
    detectedContentType: text(),
    sizeBytes: bigint({ mode: 'number' }).notNull(),
    storageKey: text().notNull().unique(),
    status: fileStatus().notNull().default('AWAITING_UPLOAD'),
    virusScanStatus: virusScanStatus().notNull().default('PENDING'),
    rejectedReason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    uploadedAt: timestamp({ withTimezone: true }),
    scannedAt: timestamp({ withTimezone: true }),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('files_owner_idx').on(t.ownerUserId, t.purpose)],
);
