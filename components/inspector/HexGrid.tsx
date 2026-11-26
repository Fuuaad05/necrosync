import { hexRows } from '@/lib/hexDump';
import { FIELD_DISPLAY, FIELD_LAYOUT, RECORD_WIDTH, fieldAt, fieldRange, type FieldName } from '@/lib/legacyLayout';
import { cn } from '@/lib/utils';

interface HexGridProps {
  readonly raw: string;
  /** Field that caused a parse error, drawn in the alert color. */
  readonly badField: FieldName | null;
  readonly truncated: boolean;
}

/** Band color per byte: alternating accent/frame by field, alert for bad bytes. */
function byteClass(offset: number, badField: FieldName | null): string {
  if (offset >= RECORD_WIDTH) return 'bg-alert/30 text-alert';
  const field = fieldAt(offset);
  if (!field) return '';
  if (field.name === badField) return 'bg-alert/30 text-alert';
  const index = FIELD_LAYOUT.indexOf(field);
  return index % 2 === 0 ? 'bg-vector-accent/25 text-vector-text' : 'bg-frame text-slate-300';
}

export function HexGrid({ raw, badField, truncated }: HexGridProps): React.ReactElement {
  const rows = hexRows(raw, 0, raw.length, 16);

  return (
    <div>
      <ul className="mb-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-code text-[10px] text-slate-400">
        {FIELD_LAYOUT.map((f, i) => (
          <li key={f.name} className="flex items-center gap-1">
            <span
              aria-hidden
              className={cn('h-2 w-2', f.name === badField ? 'bg-alert' : i % 2 === 0 ? 'bg-vector-accent/60' : 'bg-slate-500')}
            />
            {FIELD_DISPLAY[f.name]}[{fieldRange(f)}]
          </li>
        ))}
      </ul>

      <pre className="overflow-x-auto font-code text-[11px] leading-[17px]" aria-label="Raw hexadecimal dump">
        {rows.map((row) => (
          <div key={row.offset} className="flex gap-3 whitespace-pre">
            <span className="text-slate-600">{row.offset.toString(16).padStart(4, '0')}</span>
            <span>
              {row.hex.map((h, i) => (
                <span key={i} className={byteClass(row.offset + i, badField)}>
                  {h}
                  {i < row.hex.length - 1 ? ' ' : ''}
                </span>
              ))}
              {' '.repeat(Math.max(0, 16 - row.hex.length) * 3)}
            </span>
            <span className="text-slate-400">
              |
              {Array.from(row.ascii).map((c, i) => (
                <span key={i} className={byteClass(row.offset + i, badField)}>
                  {c}
                </span>
              ))}
              |
            </span>
          </div>
        ))}
      </pre>

      {truncated && (
        <p className="mt-1 font-code text-[10px] text-alert">
          EOR at byte {raw.length}: {RECORD_WIDTH - raw.length} bytes short of LRECL {RECORD_WIDTH}
        </p>
      )}
    </div>
  );
}
