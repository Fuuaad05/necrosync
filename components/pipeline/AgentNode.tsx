import type { AgentId, AgentState } from '@/lib/usePipeline';
import { cn } from '@/lib/utils';

import { AGENT_META, formatMs } from './agentMeta';
import { StatusBadge } from './StatusBadge';

interface AgentNodeProps {
  readonly id: AgentId;
  readonly agent: AgentState;
  /** Records the agent turned away (shown only for Agent 1). */
  readonly rejected?: number;
}

export function AgentNode({ id, agent, rejected }: AgentNodeProps): React.ReactElement {
  const meta = AGENT_META[id];
  const pct = agent.total > 0 ? Math.min(100, (agent.processed / agent.total) * 100) : 0;

  return (
    <li
      aria-label={meta.title}
      className={cn(
        'border bg-vector-bg p-2 font-code',
        agent.status === 'running' ? meta.border : 'border-frame',
        agent.status === 'error' && 'border-alert',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className={cn('text-[11px] font-semibold leading-4', agent.status === 'idle' ? 'text-slate-400' : meta.text)}>
          {meta.title}
        </h3>
        <StatusBadge meta={meta} status={agent.status} />
      </div>

      <p className="text-[10px] leading-4 text-slate-500">{meta.role}</p>

      <div
        role="progressbar"
        aria-label={`${meta.title} progress`}
        aria-valuemin={0}
        aria-valuemax={agent.total}
        aria-valuenow={agent.processed}
        className="mt-1.5 h-1 bg-frame"
      >
        <div className={cn('h-full', agent.status === 'error' ? 'bg-alert' : meta.bar)} style={{ width: `${pct}%` }} />
      </div>

      <div className="mt-1 flex justify-between text-[10px] leading-4 text-slate-400">
        <span>
          <span className={cn('font-semibold', agent.status !== 'idle' && meta.text)}>
            {agent.processed}/{agent.total || '-'}
          </span>{' '}
          REC
          {rejected !== undefined && rejected > 0 && <span className="text-alert"> / {rejected} REJ</span>}
        </span>
        <span>{agent.elapsedMs > 0 ? formatMs(agent.elapsedMs) : '--'}</span>
      </div>

      <ul className="mt-1 min-h-[5rem] border-t border-frame pt-1 text-[10px] leading-4">
        {agent.log.length === 0 && <li className="text-slate-600">&gt; --</li>}
        {agent.log.map((entry, i) => (
          <li
            key={`${i}-${entry}`}
            className={cn('truncate', entry.includes('REJECT') || entry.startsWith('FAIL') ? 'text-alert' : 'text-slate-400')}
            title={entry}
          >
            &gt; {entry}
          </li>
        ))}
      </ul>
    </li>
  );
}
