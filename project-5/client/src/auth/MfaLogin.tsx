import { useState, type FormEvent } from "react";
import { Alert, Button, Stack, TextField } from "@mui/material";
import { createIsolatedAuthClient, supabase } from "../supabase";

const CODE = /^\d{6}$/;

/**
 * "MFA" tab: email + password + 6-digit code from an authenticator app, in one step.
 *
 * Signs in on a separate in-memory client, verifies the code there (session upgraded to aal2),
 * and only then gives the verified session to the app. A wrong code never signs anyone in.
 */
export default function MfaLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const temp = createIsolatedAuthClient();
    let handedOver = false;
    try {
      const { error: signInError } = await temp.auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;

      const { data: factors, error: factorsError } = await temp.auth.mfa.listFactors();
      if (factorsError) throw factorsError;
      const totp = factors.totp[0];
      if (!totp) {
        throw new Error(
          "This account has no authenticator app set up. Use the Sign in tab, then set it up from the shield icon.",
        );
      }

      const { data: verified, error: verifyError } = await temp.auth.mfa.challengeAndVerify({
        factorId: totp.id,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;

      // Code accepted: hand the aal2 session to the app (AuthProvider picks it up).
      const { error: setError_ } = await supabase.auth.setSession({
        access_token: verified.access_token,
        refresh_token: verified.refresh_token,
      });
      if (setError_) throw setError_;
      handedOver = true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(/invalid totp|mfa_verification_failed/i.test(message) ? "That code is wrong or expired. Try the current code." : message);
    } finally {
      // Wrong password/code: revoke the half-finished session (this session only, not other devices).
      if (!handedOver) await temp.auth.signOut({ scope: "local" }).catch(() => {});
      setBusy(false);
    }
  };

  return (
    <Stack component="form" spacing={2} onSubmit={submit} noValidate>
      {error && <Alert severity="error">{error}</Alert>}
      <Alert severity="info" variant="outlined">
        For accounts with an authenticator app. Set one up from the shield icon after signing in.
      </Alert>
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        autoFocus
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />
      <TextField
        label="6-digit code"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        required
        helperText="From your authenticator app"
        slotProps={{ htmlInput: { inputMode: "numeric", autoComplete: "one-time-code", maxLength: 6 } }}
      />
      <Button type="submit" variant="contained" size="large" disabled={busy || !email || !password || !CODE.test(code)}>
        {busy ? "Checking…" : "Sign in with code"}
      </Button>
    </Stack>
  );
}
