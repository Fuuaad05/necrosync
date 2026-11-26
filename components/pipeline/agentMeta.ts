import type { AgentId, AgentStatus } from '@/lib/usePipeline';

export interface AgentMeta {
  readonly title: string;
  readonly role: string;
  /** Solid color used for this agent's progress, glow and conduit. */
  readonly color: string;
  readonly text: string;
  readonly bar: string;
  readonly border: string;
}

export const AGENT_META: Readonly<Record<AgentId, AgentMeta>> = {
  a1: {
    title: '[Agent 1: Legacy Extractor]',
    role: 'lib/legacyParser.ts',
    color: '#00FF66',
    text: 'text-legacy-green',
    bar: 'bg-legacy-green',
    border: 'border-legacy-green',
  },
  a2: {
    title: '[Agent 2: Sanitizer & Vectorizer]',
    role: 'lib/localEmbedder.ts',
    color: '#E2E8F0',
    text: 'text-vector-text',
    bar: 'bg-vector-text',
    border: 'border-vector-text',
  },
  a3: {
    title: '[Agent 3: Vector Indexer]',
    role: 'in-memory collection',
    color: '#8B5CF6',
    text: 'text-vector-accent',
    bar: 'bg-vector-accent',
    border: 'border-vector-accent',
  },
};

export const STATUS_LABEL: Readonly<Record<AgentStatus, string>> = {
  idle: 'IDLE',
  queued: 'QUEUED',
  running: 'RUNNING',
  done: 'DONE',
  error: 'ERROR',
};

export const ALERT_COLOR = '#FF3366';

export function formatMs(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
}
