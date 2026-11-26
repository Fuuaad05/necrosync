/**
 * Fixed-width record layout shared by the parser (server) and the UI (client).
 * Keep this file free of Node imports so it can be bundled for the browser.
 *
 *   offset  width  field
 *   ------  -----  ------------
 *        0     10  ID
 *       10     30  ACCOUNT_TYPE
 *       40     14  TIMESTAMP     (YYYYMMDDHHMMSS, treated as UTC)
 *       54    100  PAYLOAD
 */

export const ID_WIDTH = 10;
export const ACCOUNT_TYPE_WIDTH = 30;
export const TIMESTAMP_WIDTH = 14;
export const PAYLOAD_WIDTH = 100;

export const HEADER_WIDTH = ID_WIDTH + ACCOUNT_TYPE_WIDTH + TIMESTAMP_WIDTH;
export const RECORD_WIDTH = HEADER_WIDTH + PAYLOAD_WIDTH;

export type FieldName = 'id' | 'accountType' | 'timestamp' | 'payload';

export interface FieldSpec {
  readonly name: FieldName;
  readonly start: number;
  readonly length: number;
}

export const FIELD_LAYOUT: readonly FieldSpec[] = [
  { name: 'id', start: 0, length: ID_WIDTH },
  { name: 'accountType', start: ID_WIDTH, length: ACCOUNT_TYPE_WIDTH },
  { name: 'timestamp', start: ID_WIDTH + ACCOUNT_TYPE_WIDTH, length: TIMESTAMP_WIDTH },
  { name: 'payload', start: HEADER_WIDTH, length: PAYLOAD_WIDTH },
];

/** Short labels used in the UI, e.g. `ID[0..9]`. */
export const FIELD_DISPLAY: Readonly<Record<FieldName, string>> = {
  id: 'ID',
  accountType: 'ACCOUNT',
  timestamp: 'TIMESTAMP',
  payload: 'PAYLOAD',
};

/** Inclusive character range, e.g. `0..9`. */
export function fieldRange(f: FieldSpec): string {
  return `${f.start}..${f.start + f.length - 1}`;
}

/** Field that owns a given byte offset, or null past the end of the record. */
export function fieldAt(offset: number): FieldSpec | null {
  return FIELD_LAYOUT.find((f) => offset >= f.start && offset < f.start + f.length) ?? null;
}
