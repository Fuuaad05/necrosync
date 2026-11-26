/** Character diff and control-character display helpers for the record inspector. */

export type DiffOp = 'keep' | 'del' | 'add';

export interface DiffSegment {
  readonly op: DiffOp;
  readonly text: string;
}

/**
 * Longest-common-subsequence diff of two short strings (payloads are at most
 * 100 chars, so the O(n*m) table stays tiny). Adjacent same-op characters are
 * merged into one segment. Deletions sort before additions at a change point.
 */
export function diffChars(before: string, after: string): DiffSegment[] {
  const n = before.length;
  const m = after.length;
  const width = m + 1;
  const table = new Uint16Array((n + 1) * width);

  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] =
        before.charCodeAt(i) === after.charCodeAt(j)
          ? (table[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
    }
  }

  const out: DiffSegment[] = [];
  const push = (op: DiffOp, ch: string): void => {
    const last = out[out.length - 1];
    if (last && last.op === op) out[out.length - 1] = { op, text: last.text + ch };
    else out.push({ op, text: ch });
  };

  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before.charCodeAt(i) === after.charCodeAt(j)) {
      push('keep', before.charAt(i));
      i++;
      j++;
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) {
      push('del', before.charAt(i));
      i++;
    } else {
      push('add', after.charAt(j));
      j++;
    }
  }
  while (i < n) push('del', before.charAt(i++));
  while (j < m) push('add', after.charAt(j++));
  return out;
}

/** Unicode "control picture" for a control char (NUL -> U+2400), else the char itself. */
export function visibleChar(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code < 0x20) return String.fromCharCode(0x2400 + code);
  if (code === 0x7f) return '\u2421';
  return ch;
}

// eslint-disable-next-line no-control-regex
const CONTROL_RUN = /[\x00-\x1F\x7F]/g;

/** Replaces control characters with printable pictures so columns stay aligned. */
export function showControls(text: string): string {
  return text.replace(CONTROL_RUN, (c) => visibleChar(c));
}

export function isControl(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
}
