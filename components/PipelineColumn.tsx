import type { AgentState, PipelineState } from '@/lib/usePipeline';
import { cn } from '@/lib/utils';

import { AGENT_META } from './pipeline/agentMeta';
import { AgentNode } from './pipeline/AgentNode';
import { Conduit } from './pipeline/Conduit';

interface PipelineColumnProps {
  readonly state: PipelineState;
}

type StepState = 'todo' | 'active' | 'done';

interface Step {
  readonly label: string;
  readonly state: StepState;
}

const STEP_MARK: Readonly<Record<StepState, string>> = { todo: '[ ]', active: '[>]', done: '[x]' };

function stepOf(a: AgentState): StepState {
  if (a.status === 'done') return 'done';
  return a.status === 'running' ? 'active' : 'todo';
}

function buildSteps(s: PipelineState): Step[] {
  const { a1, a2, a3 } = s.agents;
  return [
    { label: 'OPEN DSN', state: a1.status === 'idle' ? 'todo' : 'done' },
    { label: 'PARSE FIXED-WIDTH', state: stepOf(a1) },
    { label: 'SANITIZE + EMBED', state: stepOf(a2) },
    { label: 'UPSERT VECTORS', state: stepOf(a3) },
    { label: 'QUERY READY', state: s.phase === 'indexed' ? 'done' : 'todo' },
  ];
}

export function PipelineColumn({ state }: PipelineColumnProps): React.ReactElement {
  const { a1, a2, a3 } = state.agents;
  const steps = buildSteps(state);

  return (
    <aside
      aria-label="Kiro Multi-Agent Pipeline"
      className="grid-vector flex min-w-0 flex-col border-frame max-lg:border-b lg:overflow-y-auto lg:border-r"
    >
      <div className="border-b border-frame bg-vector-bg px-3 py-1.5">
        <h2 className="text-xs font-semibold uppercase tracking-widest">Kiro Multi-Agent Pipeline</h2>
        <p className="font-code text-[10px] text-slate-500">3 agents / 5 steps</p>
      </div>

      <ol className="flex flex-col p-2">
        <AgentNode id="a1" agent={a1} rejected={state.corrupt} />
        <Conduit
          active={a1.status === 'running' || a2.status === 'running'}
          color={AGENT_META.a1.color}
          label="ParseResult[]"
        />
        <AgentNode id="a2" agent={a2} />
        <Conduit
          active={a2.status === 'running' || a3.status === 'running'}
          color={AGENT_META.a3.color}
          label={`Float32[1536] x ${a2.processed}`}
        />
        <AgentNode id="a3" agent={a3} />
      </ol>

      <div className="mt-auto border-t border-frame bg-vector-bg p-2 font-code text-[10px] leading-4">
        <h3 className="mb-1 uppercase tracking-widest text-slate-500">Pipeline steps</h3>
        <ol>
          {steps.map((step, i) => (
            <li
              key={step.label}
              className={cn(
                'flex gap-2',
                step.state === 'todo' && 'text-slate-600',
                step.state === 'active' && 'text-vector-accent',
                step.state === 'done' && 'text-vector-text',
              )}
            >
              <span aria-hidden>{STEP_MARK[step.state]}</span>
              <span>
                {i + 1}. {step.label}
              </span>
            </li>
          ))}
        </ol>
        {state.error && (
          <p role="alert" className="mt-2 break-words border border-alert p-1 text-alert">
            {state.error}
          </p>
        )}
      </div>
    </aside>
  );
}
