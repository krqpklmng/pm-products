import { useId, type SelectHTMLAttributes } from "react";
export function Select({ label, hint, className = "", children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-muted">{label}</label>
      <select id={id} aria-describedby={hint ? `${id}-d` : undefined} {...p} className="min-h-11 w-full rounded-[var(--radius-field)] bg-fill px-3 text-ink outline-none ring-accent focus:ring-2">{children}</select>
      {hint ? <p id={`${id}-d`} className="mt-1.5 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}
