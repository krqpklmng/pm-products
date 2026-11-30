import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ popup: vi.fn(), isNew: false, signOut: vi.fn(async () => {}), unlink: vi.fn(async () => {}) }));
vi.mock("@/firebase/init", () => ({ auth: {} }));
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class { setCustomParameters() {} }, EmailAuthProvider: { credential: vi.fn() },
  signInWithPopup: h.popup, getAdditionalUserInfo: () => ({ isNewUser: h.isNew }), signOut: h.signOut, unlink: h.unlink,
  linkWithPopup: vi.fn(), reauthenticateWithCredential: vi.fn(),
}));
import { googleError, NOT_LINKED, signInGoogle, unlinkGoogle } from "./googleAuth";

const user = (...ids: string[]) => ({ providerData: ids.map((providerId) => ({ providerId })), delete: vi.fn(async () => {}) });
beforeEach(() => { vi.clearAllMocks(); h.isNew = false; });

describe("Google sign-in", () => {
  it("linked staff login → signed in", async () => {
    h.popup.mockResolvedValue({ user: user("password", "google.com") });
    await signInGoogle();
    expect(h.signOut).not.toHaveBeenCalled();
  });
  it("unlinked Google account → the new empty account is deleted and signed out", async () => {
    const u = user("google.com"); h.isNew = true;
    h.popup.mockResolvedValue({ user: u });
    await expect(signInGoogle()).rejects.toMatchObject({ code: NOT_LINKED });
    expect(u.delete).toHaveBeenCalledOnce();
    expect(h.signOut).toHaveBeenCalledOnce();
  });
  it("an existing Google-only account is signed out but never deleted", async () => {
    const u = user("google.com");
    h.popup.mockResolvedValue({ user: u });
    await expect(signInGoogle()).rejects.toMatchObject({ code: NOT_LINKED });
    expect(u.delete).not.toHaveBeenCalled();
    expect(h.signOut).toHaveBeenCalledOnce();
  });
  it("never unlinks the last way to sign in", async () => {
    await expect(unlinkGoogle(user("google.com") as never)).rejects.toThrow();
    expect(h.unlink).not.toHaveBeenCalled();
  });
  it("closing the popup is not an error", () => expect(googleError({ code: "auth/popup-closed-by-user" })).toBe(""));
});
