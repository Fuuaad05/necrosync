import { hexOf } from '@/lib/hexDump';
import { FIELD_DISPLAY, FIELD_LAYOUT, type FieldName } from '@/lib/legacyLayout';
import { showControls } from '@/lib/textDiff';
import { cn } from '@/lib/utils';

interface FieldTableProps {
  readonly raw: string;
  readonly badField: FieldName | null;
}

export function FieldTable({ raw, badField }: FieldTableProps): React.ReactElement {
  return (
    <table className="w-full table-fixed border-collapse font-code text-[11px] leading-4">
      <thead className="text-left text-[9px] uppercase tracking-widest text-slate-500">
        <tr>
          <th scope="col" className="w-[5.5rem] pb-1 font-normal">Field</th>
          <th scope="col" className="w-[4.5rem] pb-1 font-normal">Range</th>
          <th scope="col" className="w-[3.75rem] pb-1 font-normal">Len</th>
          <th scope="col" className="pb-1 font-normal">Value</th>
        </tr>
      </thead>
      <tbody>
        {FIELD_LAYOUT.map((f) => {
          const slice = raw.slice(f.start, f.start + f.length);
          const bad = f.name === badField;
          const present = slice !== '';
          const shown = showControls(slice.trimEnd());
          const end = f.start + f.length - 1;
          return (
            <tr key={f.name} className={cn('border-t border-frame align-top', bad && 'text-alert')}>
              <td className="py-1 pr-2">{FIELD_DISPLAY[f.name]}</td>
              <td className={cn('py-1 pr-2', !bad && 'text-vector-accent')}>
                [{f.start}..{end}]
              </td>
              <td className="py-1 text-slate-500">{slice.length}/{f.length}</td>
              <td className="py-1">
                {present ? (
                  <>
                    <span className="break-all">&quot;{shown}&quot;</span>
                    <span className="block break-all text-[10px] text-slate-500">
                      {hexOf(slice, 10)}
                      {slice.length > 10 ? ' ..' : ''}
                    </span>
                  </>
                ) : (
                  <span className="text-alert">-- missing</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
