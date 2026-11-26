'use client';

import { useCallback, useMemo, useState } from 'react';

import { LegacyPanel } from '@/components/LegacyPanel';
import { PipelineColumn } from '@/components/PipelineColumn';
import { RecordInspector } from '@/components/RecordInspector';
import { TopBar } from '@/components/TopBar';
import { VectorPanel } from '@/components/VectorPanel';
import { usePipeline } from '@/lib/usePipeline';

export default function Home(): React.ReactElement {
  const { state, busy, loadDump, ingest, selectLine } = usePipeline();
  const [inspected, setInspected] = useState<number | null>(null);

  // Opening the inspector also selects the line, so the field map follows it.
  const inspect = useCallback(
    (lineNumber: number): void => {
      selectLine(lineNumber);
      setInspected(lineNumber);
    },
    [selectLine],
  );
  const closeInspector = useCallback((): void => setInspected(null), []);

  const inspectedLine = useMemo(
    () => (inspected === null ? null : (state.lines.find((l) => l.lineNumber === inspected) ?? null)),
    [inspected, state.lines],
  );
  const inspectedEntry = useMemo(
    () => (inspected === null ? null : (state.index.find((e) => e.lineNumber === inspected) ?? null)),
    [inspected, state.index],
  );

  return (
    <main className="flex min-h-screen flex-col bg-vector-bg lg:h-screen lg:overflow-hidden">
      <TopBar state={state} busy={busy} onLoad={() => void loadDump()} onIngest={() => void ingest()} />

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_17rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <LegacyPanel lines={state.lines} selectedLine={state.selectedLine} phase={state.phase} onInspect={inspect} />
        <PipelineColumn state={state} />
        <VectorPanel index={state.index} phase={state.phase} onJumpToLine={selectLine} onInspect={inspect} />
      </div>

      <RecordInspector line={inspectedLine} entry={inspectedEntry} onClose={closeInspector} />
    </main>
  );
}
