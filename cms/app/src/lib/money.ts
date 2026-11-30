/** "150.50" or "₱1,500" → centavos. Empty or invalid → NaN. */
export function toCentavos(s: string): number {
  const v = s.replace(/[^\d.]/g, "");
  if (!v) return NaN;
  return Math.round(parseFloat(v) * 100);
}
/** Like toCentavos but keeps a leading minus: "-100" → -10000. For bonus/deduction lines. */
export function toSignedCentavos(s: string): number {
  const neg = /^\s*[-−]/.test(s), c = toCentavos(s);
  return neg && c ? -c : c;
}
export const fromCentavos = (c: number) => (c / 100).toFixed(2);
