/**
 * Wire format of GET /api/dump: newline-delimited JSON, one DumpLine per
 * non-blank source line. Type-only imports keep Node modules out of the
 * client bundle.
 */
import type { ParseResult } from './legacyParser';

export interface DumpLine {
  /** 1-based line number in the source file. */
  readonly lineNumber: number;
  /** The source line exactly as stored (CR/LF removed). */
  readonly raw: string;
  readonly result: ParseResult;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Parses and shape-checks one NDJSON line. Returns null on anything malformed. */
export function parseDumpLine(json: string): DumpLine | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(value)) return null;

  const { lineNumber, raw, result } = value;
  if (typeof lineNumber !== 'number' || typeof raw !== 'string' || !isObject(result)) return null;
  if (typeof result.ok !== 'boolean') return null;

  if (result.ok) {
    if (!isObject(result.record)) return null;
  } else if (!isObject(result.error) || typeof result.error.code !== 'string') {
    return null;
  }

  return value as unknown as DumpLine;
}
