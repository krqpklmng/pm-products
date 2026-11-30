import { Banner } from "@pm/ui";
export function AdminPage({ intro, readOnly, children }: { intro?: React.ReactNode; readOnly?: boolean; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-5 py-5">
      {intro ? <p className="max-w-2xl text-muted">{intro}</p> : null}
      {readOnly ? <Banner kind="info" icon="visibility">You can view this page but not change it.</Banner> : null}
      {children}
    </div>
  );
}
export const SectionTitle = ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => (
  <div className="mb-2 flex items-end justify-between gap-3"><h2 className="text-lg font-semibold">{children}</h2>{action}</div>
);
