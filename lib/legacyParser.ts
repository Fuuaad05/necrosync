/**
 * Agent 1: Legacy Reader.
 *
 * Parses fixed-width COBOL-style flat ASCII records into typed objects.
 *
 *   offset  width  field
 *   ------  -----  ------------
 *        0     10  ID
 *       10     30  ACCOUNT_TYPE
 *       40     14  TIMESTAMP     (YYYYMMDDHHMMSS, treated as UTC)
 *       54    100  PAYLOAD
 *
 * Total record width: 154 characters. Trailing spaces in PAYLOAD are often
 * trimmed by mainframe export jobs, so a record is accepted as soon as the
 * 54-character header is present.
 *
 * No function in this module throws on bad input. Corrupt records come back
 * as `{ ok: false, error }` results so one bad line never aborts a dump.
 */

import { Transform, type TransformCallback } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

import {
  ACCOUNT_TYPE_WIDTH,
  HEADER_WIDTH,
  ID_WIDTH,
  RECORD_WIDTH,
} from './legacyLayout';

// ---------------------------------------------------------------------------
// Layout (defined in legacyLayout.ts so the browser bundle can share it)
// ---------------------------------------------------------------------------

export * from './legacyLayout';

/** Upper bound for a buffered partial line in the stream parser. */
export const MAX_LINE_LENGTH = 1024;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ParseWarning = 'PAYLOAD_CONTROL_CHARS' | 'PAYLOAD_NON_ASCII';

export type ParseErrorCode =
  | 'INVALID_INPUT'
  | 'RECORD_TOO_SHORT'
  | 'RECORD_TOO_LONG'
  | 'INVALID_CHARACTERS'
  | 'MISSING_ID'
  | 'MISSING_ACCOUNT_TYPE'
  | 'INVALID_TIMESTAMP';

export interface LegacyRecord {
  /** 1-based line number in the source dump. */
  readonly lineNumber: number;
  /** Trimmed ID. Leading zeros are preserved. */
  readonly id: string;
  /** Trimmed account type. */
  readonly accountType: string;
  /** Raw 14-digit timestamp as stored on the mainframe. */
  readonly timestamp: string;
  /** `YYYY-MM-DDTHH:MM:SSZ`. The source carries no zone; UTC is assumed. */
  readonly isoTimestamp: string;
  /** Payload with trailing padding removed. Not sanitized (see Agent 2). */
  readonly payload: string;
  readonly warnings: readonly ParseWarning[];
}

export interface ParseError {
  readonly lineNumber: number;
  readonly code: ParseErrorCode;
  readonly message: string;
  /** First 200 characters of the offending line. */
  readonly raw: string;
}

export type ParseResult =
  | { readonly ok: true; readonly record: LegacyRecord }
  | { readonly ok: false; readonly error: ParseError };

export interface ParseSummary {
  readonly records: readonly LegacyRecord[];
  readonly errors: readonly ParseError[];
  /** Non-blank lines examined. */
  readonly linesRead: number;
}

// ---------------------------------------------------------------------------
// Single-record parsing
// ---------------------------------------------------------------------------

const PRINTABLE_ASCII = /^[\x20-\x7E]*$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\x00-\x1F\x7F]/;
// eslint-disable-next-line no-control-regex
const NON_ASCII = /[^\x00-\x7F]/;
const RAW_PREVIEW_LENGTH = 200;

function fail(lineNumber: number, code: ParseErrorCode, message: string, raw: string): ParseResult {
  return {
    ok: false,
    error: { lineNumber, code, message, raw: raw.slice(0, RAW_PREVIEW_LENGTH) },
  };
}

/** Returns an ISO-8601 UTC string, or null if `ts` is not a real date. */
function toIsoTimestamp(ts: string): string | null {
  if (!/^[0-9]{14}$/.test(ts)) return null;

  const year = Number(ts.slice(0, 4));
  const month = Number(ts.slice(4, 6));
  const day = Number(ts.slice(6, 8));
  const hour = Number(ts.slice(8, 10));
  const minute = Number(ts.slice(10, 12));
  const second = Number(ts.slice(12, 14));

  if (year < 1900 || hour > 23 || minute > 59 || second > 59) return null;

  // Round-trip through Date to reject Feb 30, month 13, and similar.
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }

  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)}Z`;
}

/**
 * Parses one fixed-width record. Never throws.
 *
 * @param line       The record text. A trailing CR/LF is ignored.
 * @param lineNumber 1-based position in the source, carried into the result.
 */
export function parseRecord(line: unknown, lineNumber = 1): ParseResult {
  if (typeof line !== 'string') {
    return fail(lineNumber, 'INVALID_INPUT', `Expected a string record, got ${typeof line}`, '');
  }

  const text = line.replace(/[\r\n]+$/, '');

  if (text.length < HEADER_WIDTH) {
    return fail(
      lineNumber,
      'RECORD_TOO_SHORT',
      `Record is ${text.length} chars; header needs at least ${HEADER_WIDTH}`,
      text,
    );
  }
  if (text.length > RECORD_WIDTH) {
    return fail(
      lineNumber,
      'RECORD_TOO_LONG',
      `Record is ${text.length} chars; maximum is ${RECORD_WIDTH}`,
      text,
    );
  }

  const header = text.slice(0, HEADER_WIDTH);
  if (!PRINTABLE_ASCII.test(header)) {
    return fail(
      lineNumber,
      'INVALID_CHARACTERS',
      'ID, ACCOUNT_TYPE or TIMESTAMP contains a non-printable or non-ASCII character',
      text,
    );
  }

  const id = header.slice(0, ID_WIDTH).trim();
  const accountType = header.slice(ID_WIDTH, ID_WIDTH + ACCOUNT_TYPE_WIDTH).trim();
  const timestamp = header.slice(ID_WIDTH + ACCOUNT_TYPE_WIDTH);

  if (id === '') return fail(lineNumber, 'MISSING_ID', 'ID field is blank', text);
  if (accountType === '') {
    return fail(lineNumber, 'MISSING_ACCOUNT_TYPE', 'ACCOUNT_TYPE field is blank', text);
  }

  const isoTimestamp = toIsoTimestamp(timestamp);
  if (isoTimestamp === null) {
    return fail(
      lineNumber,
      'INVALID_TIMESTAMP',
      `TIMESTAMP "${timestamp}" is not a valid YYYYMMDDHHMMSS date`,
      text,
    );
  }

  const payload = text.slice(HEADER_WIDTH).trimEnd();
  const warnings: ParseWarning[] = [];
  if (CONTROL_CHARS.test(payload)) warnings.push('PAYLOAD_CONTROL_CHARS');
  if (NON_ASCII.test(payload)) warnings.push('PAYLOAD_NON_ASCII');

  return {
    ok: true,
    record: { lineNumber, id, accountType, timestamp, isoTimestamp, payload, warnings },
  };
}

// ---------------------------------------------------------------------------
// Whole-dump parsing
// ---------------------------------------------------------------------------

function isBlank(line: string): boolean {
  return line.trim() === '';
}

/** Parses an in-memory dump. Blank lines are skipped but still numbered. */
export function parseDump(text: string): ParseSummary {
  const records: LegacyRecord[] = [];
  const errors: ParseError[] = [];
  let linesRead = 0;

  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? '').replace(/\r$/, '');
    if (isBlank(line)) continue;
    linesRead++;
    const result = parseRecord(line, i + 1);
    if (result.ok) records.push(result.record);
    else errors.push(result.error);
  }

  return { records, errors, linesRead };
}

// ---------------------------------------------------------------------------
// Streaming parser
// ---------------------------------------------------------------------------

/**
 * Transform stream: raw bytes (or strings) in, `ParseResult` objects out.
 *
 * Bytes are decoded as latin1 so every byte maps to exactly one character and
 * the 154-column layout holds regardless of chunk boundaries. A line that
 * grows past MAX_LINE_LENGTH without a newline is reported once and the rest
 * of it is discarded, which bounds memory on binary or newline-free input.
 */
export class LegacyRecordStream extends Transform {
  private readonly decoder = new StringDecoder('latin1');
  private pending = '';
  private lineNumber = 0;
  private discarding = false;

  constructor() {
    super({ readableObjectMode: true, decodeStrings: false });
  }

  override _transform(chunk: Buffer | string, _encoding: BufferEncoding, callback: TransformCallback): void {
    try {
      this.consume(typeof chunk === 'string' ? chunk : this.decoder.write(chunk));
      callback();
    } catch (err) {
      callback(err instanceof Error ? err : new Error(String(err)));
    }
  }

  override _flush(callback: TransformCallback): void {
    try {
      const rest = this.decoder.end();
      if (rest) this.consume(rest);
      if (!this.discarding && this.pending !== '') {
        this.lineNumber++;
        this.emitLine(this.pending);
      }
      this.pending = '';
      callback();
    } catch (err) {
      callback(err instanceof Error ? err : new Error(String(err)));
    }
  }

  private consume(text: string): void {
    let start = 0;
    for (;;) {
      const newline = text.indexOf('\n', start);
      if (newline === -1) break;

      this.lineNumber++;
      if (this.discarding) {
        this.discarding = false;
      } else {
        this.emitLine(this.pending + text.slice(start, newline));
      }
      this.pending = '';
      start = newline + 1;
    }

    if (this.discarding) return;

    this.pending += text.slice(start);
    if (this.pending.length > MAX_LINE_LENGTH) {
      this.push(
        fail(
          this.lineNumber + 1,
          'RECORD_TOO_LONG',
          `Line exceeds ${MAX_LINE_LENGTH} chars without a newline; discarding the rest of it`,
          this.pending,
        ),
      );
      this.pending = '';
      this.discarding = true;
    }
  }

  private emitLine(rawLine: string): void {
    const line = rawLine.replace(/\r$/, '');
    if (isBlank(line)) return;
    this.push(parseRecord(line, this.lineNumber));
  }
}

export function createLegacyParserStream(): LegacyRecordStream {
  return new LegacyRecordStream();
}
