export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-[10px] bg-fill p-0.5">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`min-h-9 rounded-[8px] px-3.5 text-sm font-medium ${value === v ? "bg-surface text-ink shadow-sm" : "text-muted"}`}>{l}</button>
      ))}
    </div>
  );
}
