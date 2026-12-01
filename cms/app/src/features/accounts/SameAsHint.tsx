import { useState } from "react";
import { isManager, sameAsCandidates, type Account } from "@pm/shared";
import { Icon } from "@pm/ui";
import { useLive } from "@/data/live";
import { markNotSame, markSameAs } from "@/data/accountWrites";
import { useSession } from "@/stores/session";
import { MergeSheet } from "./MergeSheet";

/**
 * Quiet hint when an account from the sign-up page looks like someone already on file (same mobile, email, Reclub ID or name).
 * Cashiers mark it "Same person" (and can use the older account now); managers can merge right away.
 */
export function SameAsHint({ account, onUse, readOnly }: { account: Account; onUse?: (id: string) => void; readOnly?: boolean }) {
  const customers = useLive((s) => s.customers);
  const manager = isManager(useSession((s) => s.claims?.r ?? ""));
  const [merge, setMerge] = useState<[Account, Account] | null>(null);
  const a = customers.find((c) => c.id === account.id) ?? account;
  const found = sameAsCandidates(a, customers);
  if (!found.length || readOnly) return null;

  return (
    <div className="space-y-2">
      {found.map(({ account: o, reason }) => {
        // keep the older account; the sign-up merges into it
        const [keep, s] = a.signup && !o.signup ? [o, a] : !a.signup && o.signup ? [a, o] : [o, a];
        const marked = s.sameAs === keep.id;
        return (
          <div key={o.id} role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-field)] bg-[#EFF6FF] px-3.5 py-2.5 text-[14px] text-[#1E3A8A]">
            <Icon name="group" size={20} className="shrink-0" />
            <p className="min-w-0 flex-1">{marked
              ? <>Marked as the same person as <b className="font-semibold">{o.name}</b>.{manager ? "" : " A manager will merge them."}</>
              : <>Might be the same person as <b className="font-semibold">{o.name}</b> (same {reason}).</>}</p>
            <span className="flex flex-wrap gap-1">
              {!marked ? <button className="min-h-10 rounded-full bg-white px-3 font-semibold" onClick={() => { markSameAs(s, keep); if (onUse && a.id === s.id) onUse(keep.id); }}>{onUse && a.id === s.id ? `Same person, use ${keep.name.split(" ")[0]}` : "Same person"}</button> : null}
              {manager ? <button className="min-h-10 rounded-full bg-white px-3 font-semibold" onClick={() => setMerge([keep, s])}>Merge</button> : null}
              {!marked ? <button className="min-h-10 rounded-full px-3 font-medium" onClick={() => markNotSame(a, o)}>Not the same</button> : null}
            </span>
          </div>
        );
      })}
      {merge ? <MergeSheet first={merge[0]} second={merge[1]} onClose={() => setMerge(null)} onMerged={(id) => { setMerge(null); onUse?.(id); }} /> : null}
    </div>
  );
}
