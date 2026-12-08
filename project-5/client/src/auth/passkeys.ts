// Passkey (WebAuthn) helpers. Supabase Auth runs the ceremony; see supabase.auth.signInWithPasskey,
// supabase.auth.registerPasskey and supabase.auth.passkey.list/delete.

/** True when this browser can use passkeys here (needs HTTPS, or http://localhost). */
export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && window.isSecureContext && typeof window.PublicKeyCredential === "function";
}

type MaybeWebAuthnError = { name?: string; code?: string; message?: string; cause?: { name?: string; message?: string } };

/**
 * A message for the user, or null only when our own code aborted the ceremony (e.g. a newer
 * passkey request replaced it). Everything else is reported, because browsers use the same
 * NotAllowedError for "cancelled", "timed out" and "no authenticator available", and hiding it
 * leaves the user with no feedback at all.
 */
export function passkeyErrorMessage(err: unknown, action: "add" | "signin"): string | null {
  // Full details for debugging in the browser console (no secrets in WebAuthn errors).
  console.warn("Passkey error", err);

  const e = (err ?? {}) as MaybeWebAuthnError;
  const cause = e.cause?.name ?? e.name;

  if (e.code === "ERROR_CEREMONY_ABORTED") return null;

  if (cause === "NotAllowedError" || cause === "AbortError") {
    return action === "add"
      ? "No passkey was saved: the prompt was closed, timed out, or your device couldn't create one. " +
          "On Windows, make sure Windows Hello (PIN, face or fingerprint) is set up, or choose " +
          "“Use a phone or tablet” / your password manager in the prompt, then try again."
      : "No passkey was used: the prompt was closed or timed out, or this device has no passkey for " +
          "this site. Sign in with email or phone, then add one from the key icon.";
  }

  switch (e.code) {
    case "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED":
      return "This device already has a passkey for your account.";
    case "ERROR_INVALID_DOMAIN":
    case "ERROR_INVALID_RP_ID":
      return "Passkeys aren't set up for this website address. The Supabase passkey settings (RP ID and origins) must match this site.";
    case "webauthn_challenge_expired":
      return "That took too long. Please try again.";
  }
  if (cause === "SecurityError") {
    return "Passkeys aren't allowed on this website address. Check the RP ID and origins in the Supabase passkey settings.";
  }
  if (cause === "InvalidStateError") return "This device already has a passkey for your account.";
  if (cause === "NotSupportedError") return "This device or browser can't create this kind of passkey.";
  return e.message || "Something went wrong with the passkey. Please try again.";
}
