import { Icon } from "./Icon";
const tone = {
  warn: "bg-[#FFF7ED] text-[#9A3412]",
  danger: "bg-[#FEF2F2] text-danger",
  info: "bg-accent-soft text-accent",
};
export function Banner({ kind = "info", icon = "info", children }: { kind?: keyof typeof tone; icon?: string; children: React.ReactNode }) {
  return (
    <div role="status" className={`flex items-start gap-2.5 rounded-[var(--radius-field)] px-3.5 py-2.5 text-sm ${tone[kind]}`}>
      <Icon name={icon} size={20} className="mt-px shrink-0" />
      <div>{children}</div>
    </div>
  );
}
