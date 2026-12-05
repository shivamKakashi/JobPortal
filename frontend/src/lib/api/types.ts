/**
 * Shapes shared by every endpoint (PRD §6.2).
 */

/** What every call returns: the unwrapped `data`, the ETag of versioned records, and the next cursor of lists. */
export interface ApiResult<T> {
  data: T;
  /** Strong ETag of a versioned resource; send it back as `ifMatch`. */
  etag: string | null;
  /** Cursor pagination (PRD §6.6): pass it as `cursor` to get the next page. */
  nextCursor: string | null;
}

/** Query string values; empty values are skipped, arrays repeat the key. */
export type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

/** One field error inside a VALIDATION_ERROR problem. */
export interface FieldError {
  field: string;
  code: string;
  message: string;
}

/** ISO-8601 date-time string as sent by the API. */
export type IsoDateTime = string;
export type Id = string;
