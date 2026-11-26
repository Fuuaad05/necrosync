interface ConduitProps {
  readonly active: boolean;
  readonly color: string;
  readonly label: string;
}

/** Dashed vertical link between two agents. It moves while data flows. */
export function Conduit({ active, color, label }: ConduitProps): React.ReactElement {
  return (
    <li aria-hidden className="flex h-9 items-center gap-2 pl-5 font-code text-[9px] text-slate-500">
      <span
        className="flow-v h-full"
        data-active={active}
        style={{ '--flow-color': active ? color : undefined } as React.CSSProperties}
      />
      <span>{label}</span>
    </li>
  );
}
