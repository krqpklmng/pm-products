import { useId, type InputHTMLAttributes } from "react";

export function Field({ label, hint, error, className = "", ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-muted">{label}</label>
      <input
        id={id}
        {...p}
        aria-invalid={!!error || undefined}
        aria-describedby={hint || error ? `${id}-d` : undefined}
        className="min-h-11 w-full rounded-[var(--radius-field)] bg-fill px-3.5 text-ink outline-none ring-accent placeholder:text-muted/70 focus:ring-2 aria-invalid:ring-2 aria-invalid:ring-danger"
      />
      {error ? <p id={`${id}-d`} className="mt-1.5 text-[13px] text-danger">{error}</p> : hint ? <p id={`${id}-d`} className="mt-1.5 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}
