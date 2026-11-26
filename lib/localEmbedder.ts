/**
 * Local stand-in for Agent 2 (sanitize + embed) and Agent 3 (index + search).
 *
 * THIS IS NOT A NEURAL MODEL. It builds 1536-dim vectors by feature hashing
 * (word stems plus character trigrams, signed buckets, L2-normalized) and
 * widens queries with a small hand-written concept table, so "wire transfer"
 * also reaches records that say WITHDRAWAL or SWEEP. Similarity is real cosine
 * similarity over the stored vectors. It exists so the dashboard works before
 * the OpenAI/Ollama embedder and Chroma/Qdrant store (Phase 3) are wired in.
 * Keep this file free of Node imports; it runs in the browser.
 */

import type { LegacyRecord } from './legacyParser';

export const EMBED_DIMS = 1536;
export const EMBEDDER_ID = 'local-sim-1536';
export const COLLECTION_NAME = 'necrosync_legacy';

// ---------------------------------------------------------------------------
// Sanitizer (Agent 2, step 1)
// ---------------------------------------------------------------------------

export interface SanitizeResult {
  readonly text: string;
  readonly nullBytes: number;
  readonly controlChars: number;
}

// eslint-disable-next-line no-control-regex
const NULL_RE = /\x00/g;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\x01-\x1F\x7F]/g;

/**
 * Removes NUL bytes, replaces other control characters with a space (so words
 * on either side do not fuse), and collapses runs of whitespace.
 */
export function sanitize(input: string): SanitizeResult {
  const nullBytes = (input.match(NULL_RE) ?? []).length;
  const controlChars = (input.match(CONTROL_RE) ?? []).length;
  const text = input.replace(NULL_RE, '').replace(CONTROL_RE, ' ').replace(/\s+/g, ' ').trim();
  return { text, nullBytes, controlChars };
}

// ---------------------------------------------------------------------------
// Tokens and concept expansion
// ---------------------------------------------------------------------------

const NOISE = new Set(['the', 'of', 'to', 'and', 'in', 'on', 'for', 'ref', 'cur', 'usd', 'amt']);

function stem(token: string): string {
  return token.length > 3 && token.endsWith('s') && !token.endsWith('ss') ? token.slice(0, -1) : token;
}

function tokenize(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const out: string[] = [];
  for (const w of words) {
    if (w.length < 2 || NOISE.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

const SUSPICIOUS = ['audit', 'flag', 'review', 'reviewer', 'violation', 'shortage', 'orphaned', 'waived', 'bal'];

/** Query word (stemmed) -> related words that appear in 1980s ledger text. */
const CONCEPT_ENTRIES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['wire', ['transfer', 'withdrawal', 'sweep', 'payee', 'disburse', 'out']],
  ['transfer', ['wire', 'sweep', 'withdrawal', 'from']],
  ['payroll', ['deposit', 'salary', 'cash', 'credit']],
  ['salary', ['payroll', 'deposit', 'credit']],
  ['suspicious', SUSPICIOUS],
  ['fraud', SUSPICIOUS],
  ['risk', SUSPICIOUS],
  ['anomaly', SUSPICIOUS],
  ['balance', ['bal', 'principal', 'shortage', 'violation', 'min']],
  ['loan', ['mortgage', 'payment', 'prin', 'payoff', 'escrow']],
  ['mortgage', ['loan', 'payment', 'payoff', 'escrow', 'prin']],
  ['fee', ['maint', 'waived', 'violation']],
  ['interest', ['rate', 'credit', 'int']],
  ['address', ['change', 'verified', 'old', 'new']],
  ['audit', ['review', 'reviewer', 'flag', 'clear']],
  ['deposit', ['credit', 'cash', 'payroll']],
  ['withdrawal', ['wire', 'out', 'atm', 'check']],
  ['check', ['cleared', 'payee']],
  ['tax', ['escrow', 'county', 'parcel', 'collector']],
  ['y2k', ['remediation', 'date', 'field', 'expanded']],
  ['trust', ['benef', 'distribution']],
];

// Keys are stemmed the same way query tokens are, or "suspicious" would never match.
const CONCEPTS: ReadonlyMap<string, readonly string[]> = new Map(
  CONCEPT_ENTRIES.map(([key, related]) => [stem(key), related] as const),
);

// ---------------------------------------------------------------------------
// Hashing and vectors
// ---------------------------------------------------------------------------

function fnv1a(s: string, seed = 0x811c9dc5): number {
  let h = seed;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function addFeature(vec: Float32Array, feature: string, weight: number): void {
  const idx = fnv1a(feature) % EMBED_DIMS;
  const sign = (fnv1a(feature, 0x9e3779b1) & 1) === 0 ? 1 : -1;
  vec[idx] = (vec[idx] ?? 0) + sign * weight;
}

function addTokenFeatures(vec: Float32Array, token: string, weight: number, trigramWeight: number): void {
  addFeature(vec, token, weight);
  if (token.length >= 4) {
    for (let i = 0; i + 3 <= token.length; i++) addFeature(vec, `#${token.slice(i, i + 3)}`, trigramWeight);
  }
}

function normalize(vec: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += (vec[i] ?? 0) ** 2;
  const norm = Math.sqrt(sum);
  if (norm === 0) return vec;
  for (let i = 0; i < vec.length; i++) vec[i] = (vec[i] ?? 0) / norm;
  return vec;
}

export function embedDocument(text: string): Float32Array {
  const vec = new Float32Array(EMBED_DIMS);
  for (const token of tokenize(text)) addTokenFeatures(vec, token, 1, 0.25);
  return normalize(vec);
}

export interface QueryEmbedding {
  readonly vector: Float32Array;
  /** Query words as typed (stemmed). */
  readonly terms: readonly string[];
  /** Extra words added by the concept table. */
  readonly expansions: readonly string[];
}

export function embedQuery(query: string): QueryEmbedding {
  const vec = new Float32Array(EMBED_DIMS);
  const terms = Array.from(new Set(tokenize(query)));
  const expansions: string[] = [];

  for (const term of terms) {
    addTokenFeatures(vec, term, 1, 0.25);
    for (const related of CONCEPTS.get(term) ?? []) {
      const r = stem(related);
      if (terms.includes(r) || expansions.includes(r)) continue;
      expansions.push(r);
      addFeature(vec, r, 0.7);
    }
  }
  return { vector: normalize(vec), terms, expansions };
}

/** Cosine similarity of two L2-normalized vectors. */
export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) dot += (a[i] ?? 0) * (b[i] ?? 0);
  return dot;
}

export interface VectorComponent {
  readonly dim: number;
  readonly value: number;
}

/** The `n` largest-magnitude components, for display. */
export function topComponents(vec: Float32Array, n = 6): VectorComponent[] {
  const all: VectorComponent[] = [];
  for (let i = 0; i < vec.length; i++) {
    const value = vec[i] ?? 0;
    if (value !== 0) all.push({ dim: i, value });
  }
  all.sort((x, y) => Math.abs(y.value) - Math.abs(x.value) || x.dim - y.dim);
  return all.slice(0, n);
}

export function nonZeroCount(vec: Float32Array): number {
  let n = 0;
  for (let i = 0; i < vec.length; i++) if (vec[i] !== 0) n++;
  return n;
}

// ---------------------------------------------------------------------------
// Index and search (Agent 3)
// ---------------------------------------------------------------------------

export interface IndexedRecord {
  readonly id: string;
  readonly lineNumber: number;
  /** Source line exactly as stored on the mainframe. */
  readonly raw: string;
  readonly record: LegacyRecord;
  readonly sanitized: string;
  readonly strippedChars: number;
  readonly vector: Float32Array;
}

export function buildIndexedRecord(raw: string, record: LegacyRecord): IndexedRecord {
  const clean = sanitize(record.payload);
  const vector = embedDocument(`${record.accountType} ${clean.text}`);
  return {
    id: record.id,
    lineNumber: record.lineNumber,
    raw,
    record,
    sanitized: clean.text,
    strippedChars: clean.nullBytes + clean.controlChars,
    vector,
  };
}

export interface SearchHit {
  readonly rank: number;
  readonly score: number;
  readonly entry: IndexedRecord;
}

export interface SearchOutcome {
  readonly query: string;
  readonly hits: readonly SearchHit[];
  readonly terms: readonly string[];
  readonly expansions: readonly string[];
  readonly queryTop: readonly VectorComponent[];
  readonly scanned: number;
  readonly latencyMs: number;
}

export function searchIndex(
  index: readonly IndexedRecord[],
  query: string,
  k = 5,
  minScore = 0.05,
): SearchOutcome {
  const t0 = performance.now();
  const q = embedQuery(query);

  const scored = index
    .map((entry) => ({ entry, score: cosine(q.vector, entry.vector) }))
    .filter((h) => h.score >= minScore)
    .sort((a, b) => b.score - a.score || a.entry.lineNumber - b.entry.lineNumber)
    .slice(0, k)
    .map((h, i) => ({ ...h, rank: i + 1 }));

  return {
    query,
    hits: scored,
    terms: q.terms,
    expansions: q.expansions,
    queryTop: topComponents(q.vector, 6),
    scanned: index.length,
    latencyMs: performance.now() - t0,
  };
}
