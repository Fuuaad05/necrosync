import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import type { DumpLine } from '@/lib/dumpTypes';
import { createLegacyParserStream, type ParseResult } from '@/lib/legacyParser';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DUMP_PATH = join(process.cwd(), 'data', 'mainframe_dump.txt');

/**
 * Streams data/mainframe_dump.txt through the fixed-width stream parser and
 * emits one JSON object per line (NDJSON): the source line plus its parse result.
 */
export async function GET(): Promise<Response> {
  let buf: Buffer;
  try {
    buf = await readFile(DUMP_PATH);
  } catch {
    return Response.json({ error: 'DUMP_NOT_FOUND', path: 'data/mainframe_dump.txt' }, { status: 404 });
  }

  // latin1 keeps one character per byte, matching the parser's column math.
  const rawLines = buf.toString('latin1').split('\n').map((l) => l.replace(/\r$/, ''));
  const parsed = Readable.from([buf], { objectMode: false }).pipe(createLegacyParserStream());
  const encoder = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const item of parsed) {
          const result = item as ParseResult;
          const lineNumber = result.ok ? result.record.lineNumber : result.error.lineNumber;
          const entry: DumpLine = { lineNumber, raw: rawLines[lineNumber - 1] ?? '', result };
          controller.enqueue(encoder.encode(`${JSON.stringify(entry)}\n`));
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Dump-Bytes': String(buf.length),
    },
  });
}
