'use client';

import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { hexRows } from '@/lib/hexDump';
import { RECORD_WIDTH } from '@/lib/legacyLayout';
import {
  COLLECTION_NAME,
  EMBEDDER_ID,
  EMBED_DIMS,
  searchIndex,
  topComponents,
  type IndexedRecord,
  type SearchHit,
  type SearchOutcome,
} from '@/lib/localEmbedder';
import type { Phase } from '@/lib/usePipeline';
import { cn } from '@/lib/utils';

interface VectorPanelProps {
  readonly index: readonly IndexedRecord[];
  readonly phase: Phase;
  /** Select this line in the 1985 terminal and scroll to it. */
  readonly onJumpToLine: (lineNumber: number) => void;
  /** Open the byte inspector for this line. */
  readonly onInspect: (lineNumber: number) => void;
}

const SUGGESTIONS = ['wire transfer', 'payroll', 'suspicious balance'] as const;
const HEX_PREVIEW_BYTES = 64;

function round(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

function signed(n: number): string {
  return `${n >= 0 ? '+' : ''}${round(n, 4).toFixed(4)}`;
}

function hitJson(hit: SearchHit): string {
  const { entry } = hit;
  return JSON.stringify(
    {
      rank: hit.rank,
      score: round(hit.score, 4),
      id: entry.id,
      account_type: entry.record.accountType,
      timestamp: entry.record.isoTimestamp,
      payload: entry.sanitized,
      embedding: {
        model: EMBEDDER_ID,
        dims: EMBED_DIMS,
        top: topComponents(entry.vector, 4).map((c) => `${c.dim}:${signed(c.value)}`),
      },
      source: { line: entry.lineNumber, bytes: entry.raw.length, ctl_stripped: entry.strippedChars },
    },
    null,
    2,
  );
}

function Metric({ label, value, accent }: { readonly label: string; readonly value: string; readonly accent?: boolean }): React.ReactElement {
  return (
    <div className="min-w-0 border-l border-frame px-2.5 py-1 first:border-l-0">
      <div className="text-[9px] uppercase leading-3 tracking-widest text-slate-500">{label}</div>
      <div className={cn('truncate font-code text-[11px] leading-4', accent && 'text-vector-accent')}>{value}</div>
    </div>
  );
}

interface ResultItemProps {
  readonly hit: SearchHit;
  readonly onJumpToLine: (lineNumber: number) => void;
  readonly onInspect: (lineNumber: number) => void;
}

function ResultItem({ hit, onJumpToLine, onInspect }: ResultItemProps): React.ReactElement {
  const { entry } = hit;
  const json = useMemo(() => hitJson(hit), [hit]);
  const rows = useMemo(() => hexRows(entry.raw, 0, HEX_PREVIEW_BYTES), [entry.raw]);
  const hidden = Math.max(0, entry.raw.length - HEX_PREVIEW_BYTES);

  return (
    <li className="border border-frame bg-vector-bg">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-frame px-2 py-1.5">
        <span className="font-code text-[11px] text-slate-500">#{hit.rank}</span>
        <span className="font-code text-xs font-semibold text-vector-accent">{hit.score.toFixed(3)}</span>
        <div
          role="meter"
          aria-label="Cosine similarity"
          aria-valuemin={0}
          aria-valuemax={1}
          aria-valuenow={Math.max(0, hit.score)}
          className="h-1 w-24 bg-frame"
        >
          <div className="h-full bg-vector-accent" style={{ width: `${Math.min(100, Math.max(0, hit.score) * 100)}%` }} />
        </div>
        <button
          type="button"
          onClick={() => onJumpToLine(entry.lineNumber)}
          title="Show this record in the 1985 terminal"
          aria-label={`Go to 1985 line ${entry.lineNumber} in the terminal`}
          className="rounded-none border border-legacy-green bg-legacy-bg px-1.5 font-mono text-[10px] leading-4 text-legacy-green hover:bg-legacy-green hover:text-legacy-bg"
        >
          1985 / L{entry.lineNumber}
        </button>
        <span className="font-code text-[11px]">{entry.id}</span>
        <span className="text-[11px] uppercase tracking-wide text-slate-400">{entry.record.accountType}</span>
        <span className="ml-auto font-code text-[10px] text-slate-500">{entry.record.isoTimestamp}</span>
        <button
          type="button"
          onClick={() => onInspect(entry.lineNumber)}
          className="rounded-none border border-frame px-1.5 font-code text-[10px] leading-4 text-slate-300 hover:border-vector-accent hover:text-vector-accent"
        >
          INSPECT
        </button>
      </div>

      <button
        type="button"
        onClick={() => onInspect(entry.lineNumber)}
        aria-label={`Inspect record ${entry.id}`}
        className="block w-full rounded-none px-2 py-1.5 text-left text-xs leading-4 text-slate-200 hover:bg-frame/60"
      >
        {entry.sanitized}
      </button>

      <div className="grid gap-px border-t border-frame bg-frame md:grid-cols-2">
        <div className="min-w-0 bg-vector-bg">
          <div className="px-2 pt-1 text-[9px] uppercase tracking-widest text-slate-500">JSON</div>
          <pre className="overflow-x-auto px-2 pb-2 pt-0.5 font-code text-[10px] leading-[14px] text-slate-300">{json}</pre>
        </div>
        <div className="min-w-0 bg-vector-bg">
          <div className="px-2 pt-1 text-[9px] uppercase tracking-widest text-slate-500">
            1985 source / hex + ascii / L{entry.lineNumber}
          </div>
          <pre className="overflow-x-auto px-2 pb-2 pt-0.5 font-code text-[10px] leading-[14px] text-slate-400">
            {rows
              .map(
                (r) =>
                  `${r.offset.toString(16).padStart(4, '0')}  ${r.hex.join(' ').padEnd(47)}  |${r.ascii}|`,
              )
              .join('\n')}
            {hidden > 0 ? `\n.... +${hidden} B of ${RECORD_WIDTH}` : ''}
          </pre>
        </div>
      </div>
    </li>
  );
}

export function VectorPanel({ index, phase, onJumpToLine, onInspect }: VectorPanelProps): React.ReactElement {
  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);

  const ready = index.length > 0 && phase !== 'ingesting';
  const visible = outcome !== null && outcome.scanned === index.length ? outcome : null;

  const run = (q: string): void => {
    if (!ready || q.trim() === '') return;
    setQuery(q);
    setOutcome(searchIndex(index, q));
  };

  return (
    <section
      aria-label="2026 Resurrected Vector Store"
      className="grid-vector flex min-h-0 min-w-0 flex-col font-sans text-vector-text lg:overflow-y-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-frame bg-vector-bg px-3 py-1.5">
        <h2 className="text-xs font-semibold uppercase tracking-widest">2026 Resurrected Vector Store</h2>
        <p className="font-code text-[10px] text-slate-500">
          <span
            data-testid="indexed-counter"
            className={cn('mr-3 border px-1.5 text-[11px] font-semibold', index.length > 0 ? 'border-vector-accent text-vector-accent' : 'border-frame')}
          >
            {index.length} INDEXED
          </span>
          EMBEDDER {EMBEDDER_ID} / STORE in-memory
        </p>
      </div>

      <div className="grid grid-cols-3 border-b border-frame bg-vector-bg sm:grid-cols-[1.9fr_1fr_1fr_1fr_1fr_1.2fr]">
        <Metric label="Collection" value={COLLECTION_NAME} />
        <Metric label="Vectors" value={String(index.length)} accent={index.length > 0} />
        <Metric label="Dims" value={String(EMBED_DIMS)} />
        <Metric label="Metric" value="cosine" />
        <Metric label="Scanned" value={visible ? String(visible.scanned) : '--'} />
        <Metric label="Query latency" value={visible ? `${visible.latencyMs.toFixed(2)} ms` : '--'} accent={visible !== null} />
      </div>

      <div className="space-y-2 border-b border-frame bg-vector-bg p-3">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            run(query);
          }}
          className="flex"
        >
          <label htmlFor="vector-query" className="sr-only">
            Semantic search over legacy records
          </label>
          <input
            id="vector-query"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={!ready}
            maxLength={200}
            autoComplete="off"
            spellCheck={false}
            placeholder={ready ? 'Ask the 1985 ledger: e.g. wire transfer' : 'Index empty: run Execute Vector Ingestion'}
            className="min-w-0 flex-1 rounded-none border border-frame bg-vector-bg px-2.5 py-2 font-code text-xs text-vector-text placeholder:text-slate-600 focus:border-vector-accent disabled:cursor-not-allowed disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!ready || query.trim() === ''}
            className="flex items-center gap-1.5 rounded-none border border-vector-accent bg-vector-accent px-3 text-xs font-semibold uppercase tracking-wider text-white hover:bg-vector-bg hover:text-vector-accent disabled:cursor-not-allowed disabled:border-frame disabled:bg-frame disabled:text-slate-500"
          >
            <Search aria-hidden size={12} />
            Query
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-widest text-slate-500">Try</span>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={!ready}
              onClick={() => run(s)}
              className="rounded-none border border-frame px-2 py-0.5 font-code text-[11px] text-slate-300 hover:border-vector-accent hover:text-vector-accent disabled:cursor-not-allowed disabled:text-slate-600 disabled:hover:border-frame disabled:hover:text-slate-600"
            >
              {s}
            </button>
          ))}
        </div>

        {visible && (
          <p className="break-words font-code text-[10px] leading-4 text-slate-500" aria-live="polite">
            QUERY <span className="text-slate-300">{visible.query.trim().toLowerCase() || '--'}</span>
            {visible.expansions.length > 0 && (
              <>
                {' '}
                +CONCEPTS <span className="text-vector-accent">{visible.expansions.join(' ')}</span>
              </>
            )}
            {' '}
            QUERY-VEC[{visible.queryTop.map((c) => `${c.dim}:${signed(c.value)}`).join(' ')} ...]
          </p>
        )}
      </div>

      <div className="flex-1 p-3">
        {!ready && (
          <p className="border border-frame bg-vector-bg p-3 font-code text-xs text-slate-500">
            {phase === 'ingesting'
              ? `Indexing... ${index.length} vectors stored.`
              : 'No vectors. Run Execute Vector Ingestion to embed every valid record, then query it here.'}
          </p>
        )}

        {ready && !visible && (
          <p className="border border-frame bg-vector-bg p-3 font-code text-xs text-slate-500">
            {index.length} vectors ready. Enter a query or pick one above.
          </p>
        )}

        {visible && visible.hits.length === 0 && (
          <p className="border border-frame bg-vector-bg p-3 font-code text-xs text-slate-400">
            No vector scored 0.05 or higher for &quot;{visible.query}&quot;.
          </p>
        )}

        {visible && visible.hits.length > 0 && (
          <ol className="space-y-2">
            {visible.hits.map((hit) => (
              <ResultItem key={hit.entry.id} hit={hit} onJumpToLine={onJumpToLine} onInspect={onInspect} />
            ))}
          </ol>
        )}
      </div>

      <p className="border-t border-frame bg-vector-bg px-3 py-1.5 font-code text-[10px] leading-4 text-slate-600">
        {EMBEDDER_ID} is a local simulator (hashed word/trigram features plus a concept table), not a neural model. OpenAI/Ollama
        embeddings and Chroma/Qdrant replace it in the next phase.
      </p>
    </section>
  );
}
