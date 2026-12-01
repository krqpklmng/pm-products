import { useParams } from "react-router";
import { FullScreenMessage } from "@pm/ui";
import { useSession } from "@/stores/session";
import { coachGuard } from "@/app/coachGuard";
import { CoachLogin } from "./CoachLogin";
import { CoachApp } from "./CoachApp";

/** /:tenant/coach — the coach's phone view, or its sign-in. */
export function CoachRoute() {
  const tenant = (useParams().tenant ?? "").toLowerCase();
  const s = useSession();
  const g = coachGuard(s, tenant);
  if (g === "loading") return <FullScreenMessage icon="hourglass_top" title="Opening your schedule" />;
  if (g === "signed-out") return <CoachLogin tenant={tenant} />;
  if (g === "ready") return <CoachApp tenant={tenant} coachId={s.coachId!} />;
  return (
    <FullScreenMessage icon="person_alert" title={g === "wrong-venue" ? "This login belongs to another venue" : "This login isn't a coach"}>
      {g === "wrong-venue" ? "Sign out, then sign in with the email this venue invited." : "Ask the venue to add you as a coach, or sign in with your coach email."}
      <button onClick={() => void s.signOut()} className="mt-5 block w-full font-semibold text-accent">Sign out</button>
    </FullScreenMessage>
  );
}
