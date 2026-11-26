/** Hex/ASCII views of legacy records. Characters are treated as latin1 bytes. */

export interface HexRow {
  readonly offset: number;
  readonly hex: readonly string[];
  readonly ascii: string;
}

function byteHex(code: number): string {
  return (code & 0xff).toString(16).padStart(2, '0').toUpperCase();
}

/** Space-separated hex of up to `max` leading bytes, e.g. `30 30 30 31`. */
export function hexOf(text: string, max = text.length): string {
  const out: string[] = [];
  const n = Math.min(text.length, max);
  for (let i = 0; i < n; i++) out.push(byteHex(text.charCodeAt(i)));
  return out.join(' ');
}

/** Classic `offset  hex  |ascii|` rows for text[start, end). */
export function hexRows(text: string, start = 0, end = text.length, perRow = 16): HexRow[] {
  const rows: HexRow[] = [];
  const stop = Math.min(end, text.length);
  for (let offset = start; offset < stop; offset += perRow) {
    const hex: string[] = [];
    let ascii = '';
    const rowEnd = Math.min(offset + perRow, stop);
    for (let i = offset; i < rowEnd; i++) {
      const code = text.charCodeAt(i) & 0xff;
      hex.push(byteHex(code));
      ascii += code >= 0x20 && code <= 0x7e ? text.charAt(i) : '.';
    }
    rows.push({ offset, hex, ascii });
  }
  return rows;
}
