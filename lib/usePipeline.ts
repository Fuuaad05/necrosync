'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';

import { parseDumpLine, type DumpLine } from './dumpTypes';
import { COLLECTION_NAME, EMBED_DIMS, buildIndexedRecord, type IndexedRecord } from './localEmbedder';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export type AgentId = 'a1' | 'a2' | 'a3';
export type AgentStatus = 'idle' | 'queued' | 'running' | 'done' | 'error';
export type Phase = 'idle' | 'loading' | 'loaded' | 'ingesting' | 'indexed' | 'error';

export const AGENT_IDS: readonly AgentId[] = ['a1', 'a2', 'a3'];

export interface AgentState {
  readonly status: AgentStatus;
  readonly processed: number;
  readonly total: number;
  readonly elapsedMs: number;
  /** Most recent log lines, oldest first. */
  readonly log: readonly string[];
}

export interface PipelineState {
  readonly phase: Phase;
  readonly lines: readonly DumpLine[];
  readonly totalLines: number | null;
  readonly valid: number;
  readonly corrupt: number;
  readonly bytes: number;
  readonly agents: Readonly<Record<AgentId, AgentState>>;
  readonly index: readonly IndexedRecord[];
  readonly error: string | null;
  readonly selectedLine: number | null;
}

const LOG_LIMIT = 5;

function emptyAgent(): AgentState {
  return { status: 'idle', processed: 0, total: 0, elapsedMs: 0, log: [] };
}

export const initialState: PipelineState = {
  phase: 'idle',
  lines: [],
  totalLines: null,
  valid: 0,
  corrupt: 0,
  bytes: 0,
  agents: { a1: emptyAgent(), a2: emptyAgent(), a3: emptyAgent() },
  index: [],
  error: null,
  selectedLine: null,
};

type Action =
  | { type: 'LOAD_START' }
  | { type: 'FETCHED'; totalLines: number; validLines: number; bytes: number }
  | { type: 'LINE'; line: DumpLine; elapsedMs: number }
  | { type: 'LOAD_DONE'; elapsedMs: number }
  | { type: 'PREP'; total: number; rerunA1: boolean }
  | { type: 'HANDOFF_STEP'; id: string; elapsedMs: number }
  | { type: 'HANDOFF_DONE'; elapsedMs: number }
  | { type: 'A2_START' }
  | { type: 'EMBEDDED'; id: string; stripped: number; elapsedMs: number }
  | { type: 'EMBED_DONE'; count: number; elapsedMs: number }
  | { type: 'A3_START' }
  | { type: 'INDEXED'; entry: IndexedRecord; elapsedMs: number }
  | { type: 'INGEST_DONE'; elapsedMs: number }
  | { type: 'FAIL'; agent: AgentId; message: string }
  | { type: 'SELECT'; lineNumber: number | null };

function patchAgent(
  state: PipelineState,
  id: AgentId,
  patch: Partial<AgentState>,
  logLine?: string,
): PipelineState {
  const current = state.agents[id];
  const log = logLine === undefined ? current.log : [...current.log, logLine].slice(-LOG_LIMIT);
  return { ...state, agents: { ...state.agents, [id]: { ...current, ...patch, log } } };
}

function reducer(state: PipelineState, action: Action): PipelineState {
  switch (action.type) {
    case 'LOAD_START':
      return patchAgent(
        { ...initialState, phase: 'loading' },
        'a1',
        { status: 'running' },
        'OPEN /data/mainframe_dump.txt',
      );

    case 'FETCHED':
      return patchAgent(
        { ...state, totalLines: action.totalLines, bytes: action.bytes },
        'a1',
        { total: action.validLines },
        `READ ${action.bytes.toLocaleString('en-US')} B / ${action.totalLines} LINES`,
      );

    case 'LINE': {
      const { result } = action.line;
      const next: PipelineState = {
        ...state,
        lines: [...state.lines, action.line],
        valid: state.valid + (result.ok ? 1 : 0),
        corrupt: state.corrupt + (result.ok ? 0 : 1),
      };
      // Agent 1 counts records it extracted; rejects are logged and shown separately.
      return patchAgent(
        next,
        'a1',
        {
          processed: state.agents.a1.processed + (result.ok ? 1 : 0),
          elapsedMs: action.elapsedMs,
        },
        result.ok ? undefined : `L${action.line.lineNumber} REJECT ${result.error.code}`,
      );
    }

    case 'LOAD_DONE':
      return patchAgent(
        { ...state, phase: 'loaded' },
        'a1',
        { status: 'done', elapsedMs: action.elapsedMs },
        `EOF ${state.valid} OK / ${state.corrupt} BAD`,
      );

    case 'PREP': {
      let next: PipelineState = { ...state, phase: 'ingesting', index: [], error: null };
      if (action.rerunA1) {
        next = patchAgent(
          next,
          'a1',
          { ...emptyAgent(), status: 'running', total: action.total },
          `HANDOFF ${action.total} RECORDS`,
        );
      }
      next = patchAgent(next, 'a2', { ...emptyAgent(), status: 'queued', total: action.total }, 'QUEUED');
      return patchAgent(next, 'a3', { ...emptyAgent(), status: 'queued', total: action.total }, 'QUEUED');
    }

    case 'HANDOFF_STEP':
      return patchAgent(
        state,
        'a1',
        { processed: state.agents.a1.processed + 1, elapsedMs: action.elapsedMs },
        `SEND ${action.id}`,
      );

    case 'HANDOFF_DONE':
      return patchAgent(
        state,
        'a1',
        { status: 'done', elapsedMs: action.elapsedMs },
        `${state.agents.a1.processed} RECORDS -> AGENT 2`,
      );

    case 'A2_START':
      return patchAgent(state, 'a2', { status: 'running' }, `SANITIZE + EMBED ${EMBED_DIMS}D`);

    case 'EMBEDDED':
      return patchAgent(
        state,
        'a2',
        { processed: state.agents.a2.processed + 1, elapsedMs: action.elapsedMs },
        `${action.id} CTL-${action.stripped}`,
      );

    case 'EMBED_DONE':
      return patchAgent(
        state,
        'a2',
        { status: 'done', elapsedMs: action.elapsedMs },
        `${action.count} VECTORS -> AGENT 3`,
      );

    case 'A3_START':
      return patchAgent(state, 'a3', { status: 'running' }, `COLLECTION ${COLLECTION_NAME}`);

    case 'INDEXED':
      return patchAgent(
        { ...state, index: [...state.index, action.entry] },
        'a3',
        { processed: state.agents.a3.processed + 1, elapsedMs: action.elapsedMs },
        `UPSERT ${action.entry.id}`,
      );

    case 'INGEST_DONE':
      return patchAgent(
        { ...state, phase: 'indexed' },
        'a3',
        { status: 'done', elapsedMs: action.elapsedMs },
        `COMMIT n=${state.index.length}`,
      );

    case 'FAIL':
      return patchAgent(
        { ...state, phase: 'error', error: action.message },
        action.agent,
        { status: 'error' },
        `FAIL ${action.message}`.slice(0, 60),
      );

    case 'SELECT':
      return { ...state, selectedLine: action.lineNumber };
  }
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

const LINE_DELAY_MS = 40;
const HANDOFF_DELAY_MS = 28;
const EMBED_DELAY_MS = 45;
const UPSERT_DELAY_MS = 40;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function pace(ms: number): number {
  return prefersReducedMotion() ? 0 : ms;
}

/** Resolves after `ms`, or immediately if `signal` aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function readNdjson(body: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<DumpLine[]> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  const out: DumpLine[] = [];
  let buffer = '';

  const drain = (final: boolean): void => {
    for (;;) {
      const nl = buffer.indexOf('\n');
      if (nl === -1) break;
      const parsed = parseDumpLine(buffer.slice(0, nl));
      if (parsed) out.push(parsed);
      buffer = buffer.slice(nl + 1);
    }
    if (final && buffer.trim() !== '') {
      const parsed = parseDumpLine(buffer);
      if (parsed) out.push(parsed);
      buffer = '';
    }
  };

  for (;;) {
    if (signal.aborted) {
      await reader.cancel();
      return out;
    }
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    drain(false);
  }
  buffer += decoder.decode();
  drain(true);
  return out;
}

export interface PipelineApi {
  readonly state: PipelineState;
  readonly busy: boolean;
  readonly loadDump: () => Promise<void>;
  readonly ingest: () => Promise<void>;
  readonly selectLine: (lineNumber: number | null) => void;
}

export function usePipeline(): PipelineApi {
  const [state, dispatch] = useReducer(reducer, initialState);
  const abortRef = useRef<AbortController | null>(null);
  const linesRef = useRef<readonly DumpLine[]>([]);
  const busyRef = useRef(false);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  /** Agent 1: fetch the dump and reveal it line by line. */
  const runLoad = useCallback(async (signal: AbortSignal): Promise<readonly DumpLine[] | null> => {
    const t0 = performance.now();
    linesRef.current = [];
    dispatch({ type: 'LOAD_START' });
    try {
      const res = await fetch('/api/dump', { signal, cache: 'no-store' });
      if (!res.ok || res.body === null) throw new Error(`GET /api/dump -> HTTP ${res.status}`);

      const headerBytes = Number(res.headers.get('X-Dump-Bytes') ?? '0');
      const all = await readNdjson(res.body, signal);
      if (signal.aborted) return null;

      dispatch({
        type: 'FETCHED',
        totalLines: all.length,
        validLines: all.filter((l) => l.result.ok).length,
        bytes: Number.isFinite(headerBytes) ? headerBytes : 0,
      });

      for (const line of all) {
        if (signal.aborted) return null;
        dispatch({ type: 'LINE', line, elapsedMs: performance.now() - t0 });
        await sleep(pace(LINE_DELAY_MS), signal);
      }
      if (signal.aborted) return null;

      dispatch({ type: 'LOAD_DONE', elapsedMs: performance.now() - t0 });
      linesRef.current = all;
      return all;
    } catch (err) {
      if (!signal.aborted) {
        dispatch({ type: 'FAIL', agent: 'a1', message: err instanceof Error ? err.message : String(err) });
      }
      return null;
    }
  }, []);

  /**
   * Agents run strictly in order: Agent 1 hands off, Agent 2 sanitizes and
   * embeds every record, then Agent 3 upserts them.
   */
  const runIngest = useCallback(
    async (lines: readonly DumpLine[], rerunA1: boolean, signal: AbortSignal): Promise<void> => {
      const good = lines.flatMap((l) => (l.result.ok ? [{ raw: l.raw, record: l.result.record }] : []));
      dispatch({ type: 'PREP', total: good.length, rerunA1 });

      let stage: AgentId = 'a1';
      try {
        if (rerunA1) {
          const t1 = performance.now();
          for (const { record } of good) {
            if (signal.aborted) return;
            dispatch({ type: 'HANDOFF_STEP', id: record.id, elapsedMs: performance.now() - t1 });
            await sleep(pace(HANDOFF_DELAY_MS), signal);
          }
          if (signal.aborted) return;
          dispatch({ type: 'HANDOFF_DONE', elapsedMs: performance.now() - t1 });
        }

        stage = 'a2';
        const t2 = performance.now();
        dispatch({ type: 'A2_START' });
        const entries: IndexedRecord[] = [];
        for (const { raw, record } of good) {
          if (signal.aborted) return;
          const entry = buildIndexedRecord(raw, record);
          entries.push(entry);
          dispatch({ type: 'EMBEDDED', id: entry.id, stripped: entry.strippedChars, elapsedMs: performance.now() - t2 });
          await sleep(pace(EMBED_DELAY_MS), signal);
        }
        if (signal.aborted) return;
        dispatch({ type: 'EMBED_DONE', count: entries.length, elapsedMs: performance.now() - t2 });

        stage = 'a3';
        const t3 = performance.now();
        dispatch({ type: 'A3_START' });
        for (const entry of entries) {
          if (signal.aborted) return;
          dispatch({ type: 'INDEXED', entry, elapsedMs: performance.now() - t3 });
          await sleep(pace(UPSERT_DELAY_MS), signal);
        }
        if (signal.aborted) return;
        dispatch({ type: 'INGEST_DONE', elapsedMs: performance.now() - t3 });
      } catch (err) {
        if (!signal.aborted) {
          dispatch({ type: 'FAIL', agent: stage, message: err instanceof Error ? err.message : String(err) });
        }
      }
    },
    [],
  );

  const start = useCallback((): AbortSignal | null => {
    if (busyRef.current) return null;
    busyRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    return controller.signal;
  }, []);

  const loadDump = useCallback(async (): Promise<void> => {
    const signal = start();
    if (!signal) return;
    try {
      await runLoad(signal);
    } finally {
      busyRef.current = false;
    }
  }, [start, runLoad]);

  const ingest = useCallback(async (): Promise<void> => {
    const signal = start();
    if (!signal) return;
    try {
      const alreadyLoaded = linesRef.current.length > 0;
      const lines = alreadyLoaded ? linesRef.current : await runLoad(signal);
      if (lines && !signal.aborted) await runIngest(lines, alreadyLoaded, signal);
    } finally {
      busyRef.current = false;
    }
  }, [start, runLoad, runIngest]);

  const selectLine = useCallback((lineNumber: number | null): void => {
    dispatch({ type: 'SELECT', lineNumber });
  }, []);

  const busy = state.phase === 'loading' || state.phase === 'ingesting';
  return { state, busy, loadDump, ingest, selectLine };
}
