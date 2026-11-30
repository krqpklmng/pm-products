const KEY = "pm.deviceId";
let mem: string | null = null;

/** Stable id for this browser/device (localStorage). */
export function deviceId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) { id = crypto.randomUUID().replaceAll("-", ""); localStorage.setItem(KEY, id); }
    return id;
  } catch {
    return (mem ??= crypto.randomUUID().replaceAll("-", ""));
  }
}
/** 4-character code used in order numbers, e.g. 20261123-A1B2-0007. */
export const deviceCode = () => deviceId().slice(0, 4).toUpperCase();
