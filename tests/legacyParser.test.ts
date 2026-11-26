import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import {
  ACCOUNT_TYPE_WIDTH,
  HEADER_WIDTH,
  ID_WIDTH,
  MAX_LINE_LENGTH,
  PAYLOAD_WIDTH,
  RECORD_WIDTH,
  TIMESTAMP_WIDTH,
  createLegacyParserStream,
  parseDump,
  parseRecord,
  type ParseResult,
} from '../lib/legacyParser';

const NUM_RUNS = 500;

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Printable ASCII with no leading/trailing space, so trim() is lossless. */
const token = (maxLength: number): fc.Arbitrary<string> =>
  fc
    .stringMatching(new RegExp(`^[!-~]([ -~]{0,${maxLength - 2}}[!-~])?$`))
    .filter((s) => s.length >= 1 && s.length <= maxLength);

const validTimestamp: fc.Arbitrary<string> = fc
  .date({ min: new Date('1950-01-01T00:00:00Z'), max: new Date('2099-12-31T23:59:59Z'), noInvalidDate: true })
  .map((d) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14));

const payloadText = fc
  .stringMatching(new RegExp(`^[ -~]{0,${PAYLOAD_WIDTH}}$`))
  .map((s) => s.trimEnd());

interface Fields {
  id: string;
  accountType: string;
  timestamp: string;
  payload: string;
}

const validFields: fc.Arbitrary<Fields> = fc.record({
  id: token(ID_WIDTH),
  accountType: token(ACCOUNT_TYPE_WIDTH),
  timestamp: validTimestamp,
  payload: payloadText,
});

const build = (f: Fields): string =>
  f.id.padEnd(ID_WIDTH) +
  f.accountType.padEnd(ACCOUNT_TYPE_WIDTH) +
  f.timestamp.padEnd(TIMESTAMP_WIDTH) +
  f.payload.padEnd(PAYLOAD_WIDTH);

/** Assert that a result is structurally well formed, whatever its outcome. */
function expectWellFormed(result: ParseResult): void {
  expect(typeof result.ok).toBe('boolean');
  if (result.ok) {
    expect(result.record.id).not.toBe('');
    expect(result.record.accountType).not.toBe('');
    expect(result.record.timestamp).toMatch(/^[0-9]{14}$/);
    expect(Number.isNaN(Date.parse(result.record.isoTimestamp))).toBe(false);
  } else {
    expect(result.error.code).toBeTypeOf('string');
    expect(result.error.message).not.toBe('');
    expect(result.error.raw.length).toBeLessThanOrEqual(200);
  }
}

// ---------------------------------------------------------------------------
// parseRecord
// ---------------------------------------------------------------------------

describe('parseRecord: resilience', () => {
  it('never throws on arbitrary unicode strings', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 400 }), (s) => {
        expectWellFormed(parseRecord(s));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('never throws on arbitrary non-string input', () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        const result = parseRecord(v);
        if (typeof v !== 'string') {
          expect(result.ok).toBe(false);
          if (!result.ok) expect(result.error.code).toBe('INVALID_INPUT');
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('never throws on strings full of NULs and control bytes', () => {
    const controlHeavy = fc.string({
      unit: fc.oneof(
        fc.integer({ min: 0, max: 31 }).map((n) => String.fromCharCode(n)),
        fc.constantFrom(' ', '0', 'A', '\x7F', '\xFF'),
      ),
      minLength: 0,
      maxLength: 300,
    });
    fc.assert(
      fc.property(controlHeavy, (s) => {
        expectWellFormed(parseRecord(s));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('survives a valid record with random bytes overwritten in it', () => {
    fc.assert(
      fc.property(
        validFields,
        fc.array(
          fc.record({
            pos: fc.nat({ max: RECORD_WIDTH + 20 }),
            ch: fc.integer({ min: 0, max: 255 }).map((n) => String.fromCharCode(n)),
          }),
          { minLength: 1, maxLength: 12 },
        ),
        (fields, edits) => {
          const chars = build(fields).split('');
          for (const { pos, ch } of edits) chars[pos] = ch;
          expectWellFormed(parseRecord(chars.join('')));
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('survives a valid record cut at any length', () => {
    fc.assert(
      fc.property(validFields, fc.nat({ max: RECORD_WIDTH }), (fields, cut) => {
        const result = parseRecord(build(fields).slice(0, cut));
        expectWellFormed(result);
        if (cut < HEADER_WIDTH) {
          expect(result.ok).toBe(false);
          if (!result.ok) expect(result.error.code).toBe('RECORD_TOO_SHORT');
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects any line longer than the record width', () => {
    fc.assert(
      fc.property(validFields, fc.string({ minLength: 1, maxLength: 50, unit: 'grapheme-ascii' }).filter((s) => s.trim() !== ''), (fields, extra) => {
        const result = parseRecord(build(fields) + extra);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error.code).toBe('RECORD_TOO_LONG');
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('parseRecord: correctness', () => {
  it('round-trips every field of a well-formed record', () => {
    fc.assert(
      fc.property(validFields, fc.nat({ max: 1_000_000 }), (fields, lineNumber) => {
        const result = parseRecord(build(fields), lineNumber);
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.record.id).toBe(fields.id);
          expect(result.record.accountType).toBe(fields.accountType);
          expect(result.record.timestamp).toBe(fields.timestamp);
          expect(result.record.payload).toBe(fields.payload);
          expect(result.record.lineNumber).toBe(lineNumber);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('produces an ISO timestamp equal to the source digits', () => {
    fc.assert(
      fc.property(validFields, (fields) => {
        const result = parseRecord(build(fields));
        expect(result.ok).toBe(true);
        if (result.ok) {
          const expected = new Date(
            Date.UTC(
              Number(fields.timestamp.slice(0, 4)),
              Number(fields.timestamp.slice(4, 6)) - 1,
              Number(fields.timestamp.slice(6, 8)),
              Number(fields.timestamp.slice(8, 10)),
              Number(fields.timestamp.slice(10, 12)),
              Number(fields.timestamp.slice(12, 14)),
            ),
          );
          expect(Date.parse(result.record.isoTimestamp)).toBe(expected.getTime());
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('accepts records whose trailing payload padding was trimmed', () => {
    fc.assert(
      fc.property(validFields, (fields) => {
        const full = parseRecord(build(fields));
        const trimmed = parseRecord(build(fields).trimEnd());
        // A blank payload trims into the header; the header itself is space padded
        // only if the timestamp is, which it never is, so this always parses.
        expect(trimmed.ok).toBe(true);
        if (full.ok && trimmed.ok) expect(trimmed.record.payload).toBe(full.record.payload);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('ignores a trailing CR or LF', () => {
    fc.assert(
      fc.property(validFields, fc.constantFrom('\n', '\r\n', '\r'), (fields, eol) => {
        const a = parseRecord(build(fields));
        const b = parseRecord(build(fields) + eol);
        expect(b).toEqual(a);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects impossible calendar dates and clock times', () => {
    const badTimestamp = fc.oneof(
      fc.constantFrom('20000230120000', '20010229120000', '19851301120000', '19850001120000', '19850100120000', '19850132120000', '19850312240000', '19850312126000', '19850312120060'),
      fc.stringMatching(/^[0-9]{14}$/).filter((s) => {
        const m = Number(s.slice(4, 6));
        const d = Number(s.slice(6, 8));
        const h = Number(s.slice(8, 10));
        return m === 0 || m > 12 || d === 0 || d > 31 || h > 23;
      }),
    );
    fc.assert(
      fc.property(validFields, badTimestamp, (fields, timestamp) => {
        const result = parseRecord(build({ ...fields, timestamp }));
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error.code).toBe('INVALID_TIMESTAMP');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects a blank ID or blank account type', () => {
    fc.assert(
      fc.property(validFields, (fields) => {
        const noId = parseRecord(build({ ...fields, id: '' }));
        expect(noId.ok).toBe(false);
        if (!noId.ok) expect(noId.error.code).toBe('MISSING_ID');

        const noType = parseRecord(build({ ...fields, accountType: '' }));
        expect(noType.ok).toBe(false);
        if (!noType.ok) expect(noType.error.code).toBe('MISSING_ACCOUNT_TYPE');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('flags, but does not reject, control characters in the payload', () => {
    fc.assert(
      fc.property(validFields, fc.integer({ min: 0, max: 31 }).filter((n) => n !== 10 && n !== 13), fc.nat({ max: 20 }), (fields, code, at) => {
        const payload = fields.payload.slice(0, at) + String.fromCharCode(code) + 'X';
        const result = parseRecord(build({ ...fields, payload: payload.slice(0, PAYLOAD_WIDTH) }));
        expect(result.ok).toBe(true);
        if (result.ok && payload.length <= PAYLOAD_WIDTH) {
          expect(result.record.warnings).toContain('PAYLOAD_CONTROL_CHARS');
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
// parseDump
// ---------------------------------------------------------------------------

describe('parseDump', () => {
  it('never throws and accounts for every non-blank line', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 2000 }), (text) => {
        const { records, errors, linesRead } = parseDump(text);
        expect(records.length + errors.length).toBe(linesRead);
        const expected = text
          .split('\n')
          .filter((l) => l.replace(/\r$/, '').trim() !== '').length;
        expect(linesRead).toBe(expected);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('keeps good records when bad lines are interleaved', () => {
    const junk = fc.string({ unit: 'binary', maxLength: 120 }).filter((s) => !s.includes('\n'));
    fc.assert(
      fc.property(fc.array(validFields, { minLength: 1, maxLength: 10 }), fc.array(junk, { maxLength: 10 }), (good, bad) => {
        const lines: string[] = [];
        const max = Math.max(good.length, bad.length);
        for (let i = 0; i < max; i++) {
          if (i < bad.length) lines.push(bad[i] as string);
          if (i < good.length) lines.push(build(good[i] as Fields));
        }
        const { records } = parseDump(lines.join('\n'));
        const ids = records.map((r) => r.id);
        for (const g of good) expect(ids).toContain(g.id);
      }),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// Stream parser
// ---------------------------------------------------------------------------

async function runStream(chunks: Buffer[]): Promise<ParseResult[]> {
  const out: ParseResult[] = [];
  const stream = Readable.from(chunks, { objectMode: false }).pipe(createLegacyParserStream());
  for await (const item of stream) out.push(item as ParseResult);
  return out;
}

function splitAt(buf: Buffer, cuts: number[]): Buffer[] {
  const points = Array.from(new Set(cuts.map((c) => c % (buf.length + 1)))).sort((a, b) => a - b);
  const parts: Buffer[] = [];
  let prev = 0;
  for (const p of [...points, buf.length]) {
    if (p > prev) parts.push(buf.subarray(prev, p));
    prev = p;
  }
  return parts;
}

describe('LegacyRecordStream', () => {
  it('produces the same results regardless of chunk boundaries', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(validFields, { minLength: 1, maxLength: 8 }),
        fc.array(fc.nat(), { maxLength: 15 }),
        async (rows, cuts) => {
          const buf = Buffer.from(rows.map(build).join('\n') + '\n', 'latin1');
          const whole = await runStream([buf]);
          const split = await runStream(splitAt(buf, cuts));
          expect(split).toEqual(whole);
          expect(whole.every((r) => r.ok)).toBe(true);
          expect(whole).toHaveLength(rows.length);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('matches parseDump on a dump that may contain garbage', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.oneof(
            validFields.map(build),
            fc.string({ unit: 'binary', maxLength: 200 }).filter((s) => !/[\n\r]/.test(s)),
          ),
          { maxLength: 12 },
        ),
        async (lines) => {
          const text = lines.join('\n');
          const buf = Buffer.from(text, 'latin1');
          const viaStream = await runStream([buf]);
          const viaDump = parseDump(buf.toString('latin1'));
          expect(viaStream.filter((r) => r.ok)).toHaveLength(viaDump.records.length);
          expect(viaStream.filter((r) => !r.ok)).toHaveLength(viaDump.errors.length);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('never throws and stays bounded on arbitrary binary input', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ maxLength: 6000 }),
        fc.array(fc.nat(), { maxLength: 10 }),
        async (bytes, cuts) => {
          const results = await runStream(splitAt(Buffer.from(bytes), cuts));
          for (const r of results) expectWellFormed(r);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('reports one error, not many, for a huge newline-free blob', async () => {
    const blob = Buffer.alloc(MAX_LINE_LENGTH * 20, 0x41);
    const results = await runStream([blob.subarray(0, 3000), blob.subarray(3000)]);
    expect(results).toHaveLength(1);
    const first = results[0];
    expect(first?.ok).toBe(false);
    if (first && !first.ok) expect(first.error.code).toBe('RECORD_TOO_LONG');
  });

  it('resumes parsing after an oversized line', async () => {
    const good = build({ id: '1', accountType: 'SAVINGS', timestamp: '19850312081502', payload: 'OK' });
    const blob = 'B'.repeat(MAX_LINE_LENGTH * 3);
    const results = await runStream([Buffer.from(`${blob}\n${good}\n`, 'latin1')]);
    expect(results).toHaveLength(2);
    expect(results[0]?.ok).toBe(false);
    expect(results[1]?.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------

describe('data/mainframe_dump.txt', () => {
  const text = readFileSync(join(__dirname, '..', 'data', 'mainframe_dump.txt'), 'latin1');

  it('parses 22 valid records and flags the 3 deliberately corrupt ones', () => {
    const { records, errors, linesRead } = parseDump(text);
    expect(linesRead).toBe(25);
    expect(records).toHaveLength(22);
    expect(errors.map((e) => e.code).sort()).toEqual(['INVALID_TIMESTAMP', 'MISSING_ID', 'RECORD_TOO_SHORT']);
  });

  it('yields identical results through the stream parser', async () => {
    const results = await runStream([Buffer.from(text, 'latin1')]);
    expect(results.filter((r) => r.ok)).toHaveLength(22);
    expect(results.filter((r) => !r.ok)).toHaveLength(3);
  });
});
