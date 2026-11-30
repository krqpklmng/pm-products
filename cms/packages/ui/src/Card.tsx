import type { HTMLAttributes } from "react";
export const Card = ({ className = "", ...p }: HTMLAttributes<HTMLDivElement>) => (
  <div {...p} className={`rounded-[var(--radius-card)] border border-line bg-surface shadow-[var(--shadow-lift)] ${className}`} />
);
