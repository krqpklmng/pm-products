import { create } from "zustand";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { auth } from "../firebase";

type S = { status: "loading" | "signed-out" | "not-owner" | "owner"; user: User | null };
export const useOwner = create<S>(() => ({ status: "loading", user: null }));
export const logout = () => signOut(auth);

export function startOwner() {
  if (import.meta.env.MODE === "demo") return useOwner.setState({ status: "owner", user: { email: "owner@picklemanage.app" } as never });
  onIdTokenChanged(auth, async (user) => {
    if (!user) return useOwner.setState({ status: "signed-out", user: null });
    const r = await user.getIdTokenResult();
    useOwner.setState({ status: r.claims.pa === true ? "owner" : "not-owner", user });
  });
}
