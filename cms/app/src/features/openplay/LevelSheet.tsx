import { useState } from "react";
import { LEVELS, LEVEL_HELP } from "@pm/shared";
import { Button, Sheet } from "@pm/ui";

/** Check-in needs a level so the queue can match fairly (V1 levelGate). */
export function LevelSheet({ name, open, onClose, onSave }: { name: string; open: boolean; onClose: () => void; onSave: (level: string) => void }) {
  const [lv, setLv] = useState("");
  return (
    <Sheet open={open} onClose={onClose} title={`${name}'s level`}
      footer={<Button className="w-full" disabled={!lv} onClick={() => onSave(lv)}>Save level and check in</Button>}>
      <p className="mb-3 text-[15px] text-muted">The queue uses this to make fair games. You can change it later in Accounts.</p>
      <div role="radiogroup" aria-label="Level" className="grid gap-2">
        {LEVELS.map(([l, short, , bg, fg]) => (
          <button key={l} role="radio" aria-checked={lv === l} onClick={() => setLv(l)}
            className={`flex min-h-14 items-center gap-3 rounded-[var(--radius-field)] border px-3 text-left transition ${lv === l ? "border-accent bg-accent-soft" : "border-border"}`}>
            <span className="inline-grid size-8 shrink-0 place-items-center rounded-full border border-line text-[13px] font-bold" style={{ background: bg, color: fg }}>{short}</span>
            <span><span className="block font-semibold">{l}</span><span className="block text-[13px] text-muted">{LEVEL_HELP[l]}</span></span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
