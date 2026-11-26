import { Database, Play } from 'lucide-react';

import { AGENT_IDS, type PipelineState } from '@/lib/usePipeline';
import { cn } from '@/lib/utils';

interface TopBarProps {
  readonly state: PipelineState;
  readonly busy: boolean;
  readonly onLoad: () => void;
  readonly onIngest: () => void;
}

interface CellProps {
  readonly label: string;
  readonly children: React.ReactNode;
  readonly className?: string;
}

function Cell({ label, children, className }: CellProps): React.ReactElement {
  return (
    <div className={cn('flex min-w-0 flex-col justify-center border-l border-frame px-3 py-1.5', className)}>
      <span className="text-[10px] uppercase leading-3 tracking-widest text-slate-500">{label}</span>
      <span className="truncate font-code text-xs leading-4">{children}</span>
    </div>
  );
}

function bufferLabel(state: PipelineState): string {
  switch (state.phase) {
    case 'idle':
      return 'IDLE';
    case 'loading':
      return `STREAMING ${state.lines.length}/${state.totalLines ?? '?'}`;
    case 'error':
      return 'FAULT';
    default:
      return `LOADED ${state.lines.length}/${state.totalLines ?? state.lines.length}`;
  }
}

export function TopBar({ state, busy, onLoad, onIngest }: TopBarProps): React.ReactElement {
  const active = AGENT_IDS.filter((id) => state.agents[id].status === 'running').length;
  const streaming = state.phase === 'loading' || state.phase === 'ingesting';

  return (
    <header className="flex flex-wrap items-stretch border-b border-frame bg-vector-bg">
      <div className="flex items-center gap-2 px-3 py-2">
        <span
          aria-hidden
          className={cn('h-2 w-2 shrink-0', streaming ? 'animate-blink bg-legacy-green' : 'bg-frame')}
        />
        <div className="leading-tight">
          <h1 className="font-code text-sm font-semibold tracking-widest">NECROSYNC</h1>
          <p className="text-[10px] uppercase tracking-widest text-slate-500">Legacy-to-vector middleware</p>
        </div>
      </div>

      <div role="group" aria-label="System status" className="flex flex-1 flex-wrap items-stretch">
        <Cell label="Live buffer" className="min-w-[9rem]">
          <span className={cn(streaming ? 'text-legacy-green' : 'text-vector-text')}>{bufferLabel(state)}</span>
          <span className="ml-2 text-slate-500">{state.bytes.toLocaleString('en-US')} B</span>
        </Cell>
        <Cell label="Kiro agents">
          <span>3 AGENTS</span>
          <span className={cn('ml-2', active > 0 ? 'text-vector-accent' : 'text-slate-500')}>{active} ACTIVE</span>
        </Cell>
        <Cell label="Parsed records">
          <span className="text-legacy-green">{state.valid} VALID</span>
          <span className="mx-1.5 text-slate-600">/</span>
          <span className={state.corrupt > 0 ? 'text-alert' : 'text-slate-500'}>{state.corrupt} CORRUPT</span>
        </Cell>
        <Cell label="Vector store">
          <span className={state.index.length > 0 ? 'text-vector-accent' : 'text-slate-500'}>
            {state.index.length} INDEXED
          </span>
          {state.phase === 'ingesting' && state.valid > 0 && (
            <span className="ml-2 text-slate-500">of {state.valid}</span>
          )}
        </Cell>
      </div>

      <div className="flex items-stretch gap-2 border-l border-frame px-3 py-2">
        <button
          type="button"
          onClick={onLoad}
          disabled={busy}
          className="flex items-center gap-2 rounded-none border border-legacy-green bg-legacy-bg px-3 font-mono text-xs uppercase tracking-wider text-legacy-green hover:bg-legacy-green hover:text-legacy-bg disabled:cursor-not-allowed disabled:border-legacy-border disabled:text-legacy-border disabled:hover:bg-legacy-bg disabled:hover:text-legacy-border"
        >
          <Play aria-hidden size={12} />
          Load Mainframe Dump
        </button>
        <button
          type="button"
          onClick={onIngest}
          disabled={busy}
          className="flex items-center gap-2 rounded-none border border-vector-accent bg-vector-accent px-3 font-sans text-xs font-semibold uppercase tracking-wider text-white hover:bg-vector-bg hover:text-vector-accent disabled:cursor-not-allowed disabled:border-frame disabled:bg-frame disabled:text-slate-500"
        >
          <Database aria-hidden size={12} />
          Execute Vector Ingestion
        </button>
      </div>
    </header>
  );
}
