export function Icon({ name, fill, className = "", size = 22 }: { name: string; fill?: boolean; className?: string; size?: number }) {
  return <span aria-hidden className={`ms ${fill ? "fill" : ""} ${className}`} style={{ fontSize: size }}>{name}</span>;
}
