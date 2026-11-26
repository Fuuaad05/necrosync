'use client';

import { useEffect, useMemo, useRef } from 'react';

import type { DumpLine } from '@/lib/dumpTypes';
import { hexOf } from '@/lib/hexDump';
import {
  FIELD_DISPLAY,
  FIELD_LAYOUT,
  HEADER_WIDTH,
  RECORD_WIDTH,
  fieldRange,
  type FieldName,
  type FieldSpec,
} from '@/lib/legacyLayout';
import type { ParseErrorCode } from '@/lib/legacyParser';
import { showControls } from '@/lib/textDiff';
import type { Phase } from '@/lib/usePipeline';
import { cn } from '@/lib/utils';

interface LegacyPanelProps {
  readonly lines: readonly DumpLine[];
  readonly selectedLine: number | null;
  readonly phase: Phase;
  /** Called when a record row is clicked or activated with the keyboard. */
  readonly onInspect: (lineNumber: number) => void;
}

const COLUMN_TICKS = Array.from({ length: RECORD_WIDTH }, (_, i) => String(i % 10)).join('');

function fieldLabel(f: FieldSpec): string {
  return `${FIELD_DISPLAY[f.name]}[${fieldRange(f)}]`;
}

/** Which field an error code points at, if it points at one. */
function errorField(code: ParseErrorCode): FieldName | null {
  switch (code) {
    case 'INVALID_TIMESTAMP':
      return 'timestamp';
    case 'MISSING_ID':
      return 'id';
    case 'MISSING_ACCOUNT_TYPE':
      return 'accountType';
    default:
      return null;
  }
}

function hex4(n: number): string {
  return n.toString(16).toUpperCase().padStart(4, '0');
}

function RecordText({ line }: { readonly line: DumpLine }): React.ReactElement {
  const { raw, result } = line;
  const error = result.ok ? null : result.error;
  const badField = error ? errorField(error.code) : null;
  const missing = error?.code === 'RECORD_TOO_SHORT' ? Math.max(0, HEADER_WIDTH - raw.length) : 0;

  return (
    <span className="type-in inline-flex">
      {FIELD_LAYOUT.map((f, i) => {
        const text = showControls(raw.slice(f.start, f.start + f.length));
        if (text === '') return null;
        return (
          <span
            key={f.name}
            style={{ width: `${f.length}ch` }}
            className={cn(
              'inline-block shrink-0 overflow-hidden',
              !error && i % 2 === 1 && 'bg-legacy-border/25',
              !error && f.name === 'payload' && 'text-legacy-green/75',
              error && 'text-alert',
              badField === f.name && 'bg-alert/25 underline decoration-alert underline-offset-2',
            )}
          >
            {text}
          </span>
        );
      })}
      {missing > 0 && (
        <span aria-hidden className="shrink-0 bg-alert/15 text-alert/60">
          {'.'.repeat(missing)}
        </span>
      )}
      {raw.length > RECORD_WIDTH && (
        <span className="shrink-0 bg-alert/25 text-alert">{showControls(raw.slice(RECORD_WIDTH))}</span>
      )}
    </span>
  );
}

export function LegacyPanel({ lines, selectedLine, phase, onInspect }: LegacyPanelProps): React.ReactElement {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Keep the newest line in view while the dump streams in.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && phase === 'loading') el.scrollTop = el.scrollHeight;
  }, [lines.length, phase]);

  // Bring the selected line into view when it is chosen from elsewhere
  // (for example the line badge on a vector result).
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || selectedLine === null || phase === 'loading') return;
    const row = box.querySelector<HTMLElement>(`[data-line="${selectedLine}"]`);
    if (!row) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
    const headerHeight = 34; // sticky ruler
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < box.scrollTop + headerHeight || bottom > box.scrollTop + box.clientHeight) {
      box.scrollTo({ top: Math.max(0, top - box.clientHeight / 2), behavior });
    }
    box.closest('section')?.scrollIntoView({ block: 'nearest', behavior });
  }, [selectedLine, phase]);

  const offsets = useMemo(() => {
    const out = new Map<number, number>();
    let pos = 0;
    for (const l of lines) {
      out.set(l.lineNumber, pos);
      pos += l.raw.length + 1;
    }
    return out;
  }, [lines]);

  const selected = useMemo(
    () => lines.find((l) => l.lineNumber === selectedLine) ?? lines[lines.length - 1] ?? null,
    [lines, selectedLine],
  );
  const selectedError = selected && !selected.result.ok ? selected.result.error : null;
  const selectedBad = selectedError ? errorField(selectedError.code) : null;

  return (
    <section
      aria-label="1985 Legacy Mainframe"
      className="zone-legacy crt flex min-h-0 min-w-0 flex-col border-frame bg-legacy-bg font-mono text-legacy-green max-lg:border-b lg:overflow-hidden lg:border-r"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-legacy-border px-3 py-1.5">
        <h2 className="text-xs font-bold uppercase tracking-widest">1985 Legacy Mainframe</h2>
        <p className="text-[10px] uppercase tracking-wider text-legacy-green/60">
          DSN=/data/mainframe_dump.txt LRECL={RECORD_WIDTH} RECFM=FB
        </p>
      </div>

      <div className="grid-legacy relative h-[26rem] min-h-0 lg:h-auto lg:flex-1">
        <div ref={scrollRef} className="scroll-legacy absolute inset-0 overflow-auto">
          <div className="min-w-max text-[11px] leading-[18px]">
            <div
              aria-hidden
              className="sticky top-0 z-10 flex w-max min-w-full select-none whitespace-pre border-b border-legacy-border bg-legacy-bg"
            >
              <span className="sticky left-0 z-[1] w-11 shrink-0 border-r border-legacy-border bg-legacy-bg" />
              <div>
                <div className="flex text-[9px] tracking-tighter text-legacy-green/80">
                  {FIELD_LAYOUT.map((f, i) => (
                    <span
                      key={f.name}
                      style={{ width: `${f.length}ch` }}
                      className={cn('shrink-0 overflow-hidden', i % 2 === 1 && 'bg-legacy-border/25')}
                    >
                      {fieldLabel(f)}
                    </span>
                  ))}
                </div>
                <div className="text-[11px] text-legacy-green/40">{COLUMN_TICKS}</div>
              </div>
            </div>

            {lines.length === 0 && (
              <div className="crt-text space-y-0.5 p-3 text-legacy-green/80">
                <p>READY.</p>
                <p>&gt; DSN=/data/mainframe_dump.txt</p>
                <p>
                  {phase === 'loading' ? '> READING DATASET' : '> AWAITING LOAD COMMAND'}
                  <span className="animate-blink">_</span>
                </p>
              </div>
            )}

            {lines.map((line) => {
              const isSelected = selected?.lineNumber === line.lineNumber;
              const error = line.result.ok ? null : line.result.error;
              const warnings = line.result.ok ? line.result.record.warnings : [];
              return (
                <div key={line.lineNumber} data-line={line.lineNumber}>
                  <button
                    type="button"
                    onClick={() => onInspect(line.lineNumber)}
                    aria-pressed={isSelected}
                    aria-label={`Inspect line ${line.lineNumber}${error ? `, ${error.code}` : ''}`}
                    className={cn(
                      'crt-text flex w-max min-w-full items-stretch whitespace-pre rounded-none text-left hover:bg-legacy-green/5',
                      isSelected && 'bg-legacy-green/10',
                      error && 'bg-alert/5 hover:bg-alert/10',
                    )}
                  >
                    <span
                      className={cn(
                        'sticky left-0 z-[1] w-11 shrink-0 select-none border-r border-legacy-border bg-legacy-bg px-1 text-right',
                        error ? 'text-alert' : 'text-legacy-green/50',
                        isSelected && 'bg-legacy-green text-legacy-bg',
                        isSelected && error && 'bg-alert',
                      )}
                    >
                      {String(line.lineNumber).padStart(3, '0')}
                    </span>
                    <RecordText line={line} />
                  </button>
                  {error && (
                    <div className="sticky left-0 w-max max-w-[min(66ch,calc(100vw-1rem))] whitespace-normal py-0.5 pl-12 text-[10px] leading-4 text-alert">
                      <span className="font-bold">[ERR: {error.code}]</span>
                      <span className="text-alert/70"> {error.message}</span>
                    </div>
                  )}
                  {warnings.length > 0 && (
                    <div className="sticky left-0 w-max max-w-[min(66ch,calc(100vw-1rem))] whitespace-normal py-0.5 pl-12 text-[10px] leading-4 text-legacy-green/60">
                      {warnings.map((w) => `[WARN: ${w}]`).join(' ')}
                      <span className="text-legacy-green/40"> sanitizer will strip</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div aria-hidden className="crt-scanlines" />
      </div>

      <div className="border-t border-legacy-border p-3">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 text-[10px] uppercase tracking-widest text-legacy-green/60">
          <h3>Field offset map</h3>
          <p>
            {selected
              ? `LINE ${selected.lineNumber} @ 0x${hex4(offsets.get(selected.lineNumber) ?? 0)} / ${selected.raw.length} B`
              : 'NO RECORD LOADED'}
          </p>
        </div>

        <div aria-hidden className="flex h-4 border border-legacy-border">
          {FIELD_LAYOUT.map((f, i) => (
            <div
              key={f.name}
              style={{ flexGrow: f.length, flexBasis: 0 }}
              className={cn(
                'min-w-0 border-l border-legacy-border first:border-l-0',
                i % 2 === 0 ? 'bg-legacy-green/25' : 'bg-legacy-green/10',
                selectedBad === f.name && 'bg-alert/60',
              )}
            />
          ))}
        </div>
        <div aria-hidden className="relative mb-2 h-3 text-[9px] text-legacy-green/50">
          {FIELD_LAYOUT.map((f) => (
            <span key={f.name} className="absolute top-0" style={{ left: `${(f.start / RECORD_WIDTH) * 100}%` }}>
              {f.start}
            </span>
          ))}
          <span className="absolute right-0 top-0">{RECORD_WIDTH}</span>
        </div>

        <table className="w-full table-fixed border-collapse text-[11px] leading-4">
          <thead className="text-left text-[10px] uppercase tracking-wider text-legacy-green/50">
            <tr>
              <th scope="col" className="w-[8.5rem] pb-1 font-normal">
                Field
              </th>
              <th scope="col" className="w-9 pb-1 font-normal">
                Len
              </th>
              <th scope="col" className="pb-1 font-normal">
                Value
              </th>
              <th scope="col" className="hidden pb-1 font-normal xl:table-cell">
                Hex (first 8)
              </th>
            </tr>
          </thead>
          <tbody>
            {FIELD_LAYOUT.map((f) => {
              const slice = selected ? selected.raw.slice(f.start, f.start + f.length) : '';
              const bad = selectedBad === f.name;
              const present = selected !== null && slice !== '';
              const shown = showControls(slice.trimEnd());
              return (
                <tr key={f.name} className={cn('border-t border-legacy-border/60', bad && 'text-alert')}>
                  <td className="whitespace-nowrap py-0.5 pr-2">{fieldLabel(f)}</td>
                  <td className="py-0.5 text-legacy-green/60">{f.length}</td>
                  <td className="truncate py-0.5 pr-2" title={shown}>
                    {present ? `"${shown}"` : '--'}
                  </td>
                  <td className="hidden truncate py-0.5 text-legacy-green/50 xl:table-cell">
                    {present ? `${hexOf(slice, 8)}${slice.length > 8 ? ' ..' : ''}` : '--'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
