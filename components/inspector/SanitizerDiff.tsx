import { useMemo } from 'react';

import { sanitize } from '@/lib/localEmbedder';
import { diffChars, showControls } from '@/lib/textDiff';
import { cn } from '@/lib/utils';

interface SanitizerDiffProps {
  /** The full 100-byte PAYLOAD field exactly as stored, padding included. */
  readonly payloadField: string;
}

function Stat({ label, value }: { readonly label: string; readonly value: number }): React.ReactElement {
  return (
    <li className={cn('border px-1.5 py-0.5', value > 0 ? 'border-alert/60 text-alert' : 'border-frame text-slate-500')}>
      {label} <span className="font-semibold">{value > 0 ? `-${value}` : '0'}</span>
    </li>
  );
}

export function SanitizerDiff({ payloadField }: SanitizerDiffProps): React.ReactElement {
  const { before, after, segments, stats } = useMemo(() => {
    const result = sanitize(payloadField);
    const padding = payloadField.length - payloadField.trimEnd().length;
    return {
      before: payloadField,
      after: result.text,
      segments: diffChars(payloadField, result.text),
      stats: { padding, nulls: result.nullBytes, controls: result.controlChars },
    };
  }, [payloadField]);

  return (
    <div className="space-y-2 font-code text-[11px] leading-4">
      <ul className="flex flex-wrap gap-1.5 text-[10px]">
        <Stat label="PAD" value={stats.padding} />
        <Stat label="NUL" value={stats.nulls} />
        <Stat label="CTL" value={stats.controls} />
        <li className="border border-frame px-1.5 py-0.5 text-slate-400">
          {before.length} B <span aria-hidden>{'->'}</span> {after.length} chars
        </li>
      </ul>

      <div>
        <p className="text-[9px] uppercase tracking-widest text-slate-500">Before / PAYLOAD[54..153]</p>
        <p className="whitespace-pre-wrap break-all border border-frame p-1.5" data-testid="diff-before">
          {segments
            .filter((s) => s.op !== 'add')
            .map((s, i) => (
              <span key={i} className={s.op === 'del' ? 'bg-alert/35 text-alert' : 'text-slate-300'}>
                {showControls(s.text)}
              </span>
            ))}
        </p>
      </div>

      <div>
        <p className="text-[9px] uppercase tracking-widest text-slate-500">After / embedded text</p>
        <p className="whitespace-pre-wrap break-all border border-frame p-1.5" data-testid="diff-after">
          {segments
            .filter((s) => s.op !== 'del')
            .map((s, i) => (
              <span key={i} className={s.op === 'add' ? 'bg-vector-accent/40 text-vector-text' : 'text-slate-300'}>
                {showControls(s.text)}
              </span>
            ))}
        </p>
      </div>
    </div>
  );
}
