import { useEffect, useRef } from "react";

/** Modal sheet: centered on desktop, docked to the bottom on phones. Uses <dialog> for focus trap and Esc. */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      // only when the browser closed it (Esc): a sheet we closed ourselves fires late and would close the one opened after it
      onClose={() => { if (open && !ref.current?.open) onClose(); }}
      // Esc asks the page to close, so a sheet that is busy stays open (a file picker's cancel bubbles here too)
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-auto mb-0 w-full max-w-none rounded-t-[var(--radius-sheet)] bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/25 backdrop:backdrop-blur-sm sm:mb-auto sm:max-w-lg sm:rounded-[var(--radius-sheet)]"
    >
      {open ? (
        <div className="flex max-h-[90dvh] flex-col">
          <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-fill sm:hidden" aria-hidden />
          <div className="flex items-center justify-between gap-3 px-6 pt-5">
            <h2 className="text-[length:var(--text-sheet)] font-semibold tracking-tight">{title}</h2>
            <button onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full bg-fill text-muted"><span className="ms" style={{ fontSize: 20 }}>close</span></button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-6 py-4">{children}</div>
          {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
