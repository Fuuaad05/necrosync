import type { AgentStatus } from '@/lib/usePipeline';
import { cn } from '@/lib/utils';

import { ALERT_COLOR, STATUS_LABEL, type AgentMeta } from './agentMeta';

interface StatusBadgeProps {
  readonly meta: AgentMeta;
  readonly status: AgentStatus;
}

/** State badge. Running and done states glow in the agent's solid color. */
export function StatusBadge({ meta, status }: StatusBadgeProps): React.ReactElement {
  let glow: string | undefined;
  if (status === 'running' || status === 'done') glow = meta.color;
  if (status === 'error') glow = ALERT_COLOR;

  return (
    <span
      data-running={status === 'running'}
      style={{ '--glow': glow } as React.CSSProperties}
      className={cn(
        'badge-glow shrink-0 border px-1.5 text-[9px] font-semibold leading-4 tracking-wider',
        (status === 'idle' || status === 'queued') && 'border-frame text-slate-500',
        status === 'queued' && 'border-dashed text-slate-400',
        status === 'running' && cn(meta.border, meta.text),
        status === 'done' && cn('border-transparent text-vector-bg', meta.bar),
        status === 'error' && 'border-alert bg-alert text-vector-bg',
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}
