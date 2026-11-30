import { useEffect } from "react";
import { Button, Icon } from "@pm/ui";
import { useSession } from "@/stores/session";

const preparedOn = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });

/** Puts the page in report-print mode: opens every "How it's counted", returns a function that restores it. */
function enterPrint(cls: string): () => void {
  const shut = [...document.querySelectorAll<HTMLDetailsElement>("details.how")].filter((d) => !d.open);
  shut.forEach((d) => { d.open = true; });
  document.body.classList.add(cls);
  return () => { shut.forEach((d) => { d.open = false; }); document.body.classList.remove(cls); };
}

/** "Export PDF" button. Ctrl+P while mounted prints the same report layout. */
export function ExportPdf({ label = "Export PDF" }: { label?: string }) {
  useEffect(() => {
    let undo: (() => void) | null = null;
    const before = () => { undo ??= enterPrint("print-report"); };
    const after = () => { undo?.(); undo = null; };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    // Demo only: ?printpreview shows the print layout on screen, since the preview pane can't open a print dialog.
    let undoPreview: (() => void) | null = null, mo: MutationObserver | null = null;
    if (import.meta.env.MODE === "demo" && new URLSearchParams(location.search).has("printpreview")) {
      undoPreview = enterPrint("print-preview");
      mo = new MutationObserver(() => document.querySelectorAll<HTMLDetailsElement>("details.how:not([open])").forEach((d) => { d.open = true; }));
      mo.observe(document.body, { childList: true, subtree: true });
    }
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); after(); mo?.disconnect(); undoPreview?.(); };
  }, []);
  return <Button variant="tinted" onClick={() => window.print()}><Icon name="picture_as_pdf" size={18} />{label}</Button>;
}

/** Header that shows only on the printed report. Place it outside any .no-print bar. */
export function PrintHeader({ tab, range, compared }: { tab: string; range: string; compared: string | null }) {
  const venue = useSession((s) => s.branding?.name ?? s.claims?.t.toUpperCase() ?? "");
  return (
      <div className="print-only mb-4 w-full border-b border-line pb-3">
        <p className="text-[13px] text-muted">{venue}</p>
        <h1 className="text-[22px] font-semibold">{tab}</h1>
        <p className="text-[14px]">{range}</p>
        {compared ? <p className="text-[14px] text-muted">{compared[0]!.toUpperCase() + compared.slice(1)}</p> : null}
        <p className="text-[13px] text-muted">Prepared on {preparedOn()}</p>
      </div>
  );
}
