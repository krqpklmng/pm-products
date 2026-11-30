import { useId, type SelectHTMLAttributes } from "react";
export function Select({ label, className = "", children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-muted">{label}</label>
      <select id={id} {...p} className="min-h-11 w-full rounded-[var(--radius-field)] bg-fill px-3 text-ink outline-none ring-accent focus:ring-2">{children}</select>
    </div>
  );
}
