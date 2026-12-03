import { useState } from "react";
import { useRouter } from "expo-router";
import { signInWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Host, Column, Text, Button, TextInput, useNativeState } from "@expo/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { auth } from "@/firebase";
import { ACCENT } from "@/ui";

const LAST_VENUE = "pm.coach.venue";
const VENUE = /^[a-z0-9][a-z0-9-]{1,30}$/;

function friendly(code: string): string {
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)) return "Email or password is incorrect.";
  if (code.includes("user-disabled")) return "This coach login is turned off. Ask the venue.";
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a minute, then try again.";
  if (code.includes("network")) return "No internet connection. Connect and try again.";
  return "Sign-in failed. Try again.";
}

/** Venue code + the email the venue invited + password. The venue code must match the login's venue (claims.t). */
export default function Login() {
  const router = useRouter();
  const venue = useNativeState(""), email = useNativeState(""), password = useNativeState("");
  const [err, setErr] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false);

  // Fill the last venue once; AsyncStorage is async so it can't be the initial state.
  useState(() => { void AsyncStorage.getItem(LAST_VENUE).then((v) => { if (v && !venue.value) venue.value = v; }); });

  async function submit() {
    setErr(""); setNote("");
    const v = venue.value.trim().toLowerCase(), e = email.value.trim().toLowerCase();
    if (!VENUE.test(v)) return setErr("Enter your venue code (letters, numbers and dashes).");
    if (!e || !password.value) return setErr("Enter your email and password.");
    setBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, e, password.value);
      const t = (await cred.user.getIdTokenResult(true)).claims.t;
      if (t !== v) { await auth.signOut(); return setErr("This login doesn't belong to that venue. Check the venue code."); }
      await AsyncStorage.setItem(LAST_VENUE, v);
      router.replace("/");
    } catch (x) { setErr(friendly((x as { code?: string }).code ?? "")); }
    finally { setBusy(false); }
  }
  async function forgot() {
    setErr(""); setNote("");
    const e = email.value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setErr("Enter your email first, then tap Forgot password.");
    try { await sendPasswordResetEmail(auth, e); setNote(`If ${e} has a coach login, a link to set a new password is on its way.`); }
    catch (x) { setErr(friendly((x as { code?: string }).code ?? "")); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fff", justifyContent: "center", padding: 24 }}>
      <Host matchContents>
        <Column spacing={12}>
          <Text textStyle={{ fontSize: 26, fontWeight: "700" }}>Sign in as a coach</Text>
          <Text textStyle={{ color: "#555" }}>Use your venue code and the email the venue invited.</Text>
          <TextInput value={venue} placeholder="Venue code (e.g. citypickle)" autoCapitalize="none" autoCorrect={false} />
          <TextInput value={email} placeholder="Email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
          <TextInput value={password} placeholder="Password" secureTextEntry autoCapitalize="none" autoComplete="current-password" onSubmitEditing={() => void submit()} />
          {err ? <Text textStyle={{ color: "#c62828" }}>{err}</Text> : null}
          {note ? <Text textStyle={{ color: ACCENT }}>{note}</Text> : null}
          <Button onPress={() => void submit()} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
          <Button variant="text" onPress={() => void forgot()}>Forgot password?</Button>
        </Column>
      </Host>
    </SafeAreaView>
  );
}
