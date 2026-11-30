import { Navigate, useParams } from "react-router";
import { FullScreenMessage } from "@pm/ui";
import { useSession } from "@/stores/session";
import { BookPage } from "./BookPage";

/** /pos/book and /admin/book aren't venues: signed-in staff go to their own venue's booking page. */
export function PublicBookPage() {
  const { tenant = "" } = useParams();
  const { claims, loading } = useSession();
  if (!["pos", "admin"].includes(tenant)) return <BookPage key={tenant} />;
  if (loading) return <FullScreenMessage icon="calendar_month" title="Loading…" />;
  return claims ? <Navigate to={`/${claims.t}/book`} replace /> : <FullScreenMessage icon="link_off" title="Booking page not found">Use your venue's own link, which ends in /book.</FullScreenMessage>;
}