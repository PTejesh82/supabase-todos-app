// Passkey (WebAuthn) helpers. Supabase Auth runs the ceremony; see supabase.auth.signInWithPasskey,
// supabase.auth.registerPasskey and supabase.auth.passkey.list/delete.

/** True when this browser can use passkeys here (needs HTTPS, or http://localhost). */
export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && window.isSecureContext && typeof window.PublicKeyCredential === "function";
}

type MaybeWebAuthnError = { name?: string; code?: string; message?: string; cause?: { name?: string } };

/**
 * A message for the user, or null when they simply cancelled the browser prompt
 * (nothing to report in that case).
 */
export function passkeyErrorMessage(err: unknown): string | null {
  const e = (err ?? {}) as MaybeWebAuthnError;
  const cause = e.cause?.name ?? e.name;

  // The user closed the prompt, it timed out, or no matching passkey was chosen.
  if (e.code === "ERROR_CEREMONY_ABORTED" || cause === "NotAllowedError" || cause === "AbortError") return null;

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
  return e.message || "Something went wrong with the passkey. Please try again.";
}
