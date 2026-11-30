import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "tinted" | "plain" | "danger";
const styles: Record<Variant, string> = {
  primary: "bg-accent text-white shadow-[var(--shadow-accent)] hover:brightness-105 active:scale-[.98]",
  tinted: "bg-accent-soft text-accent hover:brightness-[.98] active:scale-[.98]",
  plain: "text-accent hover:bg-fill",
  danger: "bg-danger text-white active:scale-[.98]",
};

export function Button({ variant = "primary", className = "", busy, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      {...p}
      disabled={p.disabled || busy}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-btn)] px-5 font-semibold transition disabled:opacity-50 ${styles[variant]} ${className}`}
    >
      {busy ? <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden /> : null}
      {children}
    </button>
  );
}
