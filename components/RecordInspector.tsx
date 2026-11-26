'use client';

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { DumpLine } from '@/lib/dumpTypes';
import { HEADER_WIDTH, RECORD_WIDTH, type FieldName } from '@/lib/legacyLayout';
import { EMBEDDER_ID, EMBED_DIMS, nonZeroCount, topComponents, type IndexedRecord } from '@/lib/localEmbedder';

import { FieldTable } from './inspector/FieldTable';
import { HexGrid } from './inspector/HexGrid';
import { SanitizerDiff } from './inspector/SanitizerDiff';

interface RecordInspectorProps {
  /** The record to inspect, or null when the drawer is closed. */
  readonly line: DumpLine | null;
  /** Its vector, when Agent 3 has indexed it. */
  readonly entry: IndexedRecord | null;
  readonly onClose: () => void;
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function Section({ title, children }: { readonly title: string; readonly children: React.ReactNode }): React.ReactElement {
  return (
    <section className="border-b border-frame px-3 py-2.5">
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">{title}</h3>
      {children}
    </section>
  );
}

function badFieldOf(code: string): FieldName | null {
  if (code === 'INVALID_TIMESTAMP') return 'timestamp';
  if (code === 'MISSING_ID') return 'id';
  if (code === 'MISSING_ACCOUNT_TYPE') return 'accountType';
  return null;
}

export function RecordInspector({ line, entry, onClose }: RecordInspectorProps): React.ReactElement | null {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const open = line !== null;

  // Move focus into the drawer, trap Tab inside it, close on Escape, and
  // hand focus back to whatever opened it.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [open, onClose]);

  if (!line) return null;

  const { raw, result } = line;
  const error = result.ok ? null : result.error;
  const badField = error ? badFieldOf(error.code) : null;
  const top = entry ? topComponents(entry.vector, 6) : [];

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/70" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Record inspector, line ${line.lineNumber}`}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[34rem] flex-col border-l border-frame bg-vector-bg font-sans text-vector-text"
      >
        <header className="flex items-center gap-2 border-b border-frame px-3 py-2">
          <h2 className="text-xs font-semibold uppercase tracking-widest">Record inspector</h2>
          <span className="border border-vector-accent px-1.5 font-code text-[11px] text-vector-accent">
            1985 / L{line.lineNumber}
          </span>
          {error ? (
            <span className="border border-alert px-1.5 font-code text-[11px] text-alert">[ERR: {error.code}]</span>
          ) : (
            <span className="border border-legacy-green px-1.5 font-code text-[11px] text-legacy-green">VALID</span>
          )}
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="ml-auto flex items-center gap-1 rounded-none border border-frame px-1.5 py-0.5 font-code text-[10px] text-slate-400 hover:border-vector-accent hover:text-vector-accent"
          >
            ESC <X aria-hidden size={11} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {error && (
            <p className="border-b border-alert/40 bg-alert/10 px-3 py-2 font-code text-[11px] leading-4 text-alert">
              {error.message}
            </p>
          )}

          <Section title={`Field offsets / ${raw.length} of ${RECORD_WIDTH} bytes`}>
            <FieldTable raw={raw} badField={badField} />
          </Section>

          <Section title="Raw hex preview">
            <HexGrid raw={raw} badField={badField} truncated={raw.length < HEADER_WIDTH} />
          </Section>

          <Section title="Sanitizer transformation">
            {error ? (
              <p className="font-code text-[11px] leading-4 text-slate-500">
                Rejected by Agent 1. This record is never sanitized, embedded or indexed.
              </p>
            ) : (
              <SanitizerDiff payloadField={raw.slice(HEADER_WIDTH)} />
            )}
          </Section>

          <Section title="Vector">
            {entry ? (
              <div className="space-y-1 font-code text-[11px] leading-4">
                <p>
                  {EMBEDDER_ID} / {EMBED_DIMS}d / {nonZeroCount(entry.vector)} non-zero / L2 = 1
                </p>
                <p className="break-all text-slate-400">
                  {top.map((c) => `${c.dim}:${c.value >= 0 ? '+' : ''}${c.value.toFixed(4)}`).join('  ')}
                </p>
                <p className="text-slate-500">
                  input: {entry.record.accountType} + sanitized payload
                </p>
              </div>
            ) : (
              <p className="font-code text-[11px] leading-4 text-slate-500">
                {error ? 'No vector. Rejected records are not embedded.' : 'Not indexed yet. Run Execute Vector Ingestion.'}
              </p>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
