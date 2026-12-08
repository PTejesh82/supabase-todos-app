import { useState, type FormEvent } from "react";
import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import { supabase } from "../supabase";

/** Supabase email codes are 6 digits by default (configurable up to 10). */
const CODE = /^\d{6,10}$/;

/**
 * Confirms a new account with the code from the "Confirm signup" email.
 *
 * Why a code and not the link: some mailboxes (work/school, security scanners) open every link in
 * a new email to check it, which would confirm the account without the owner doing anything.
 * A scanner can't type a code into this form. On success the user is signed in.
 */
export default function EmailCodeStep({ email, onBack }: { email: string; onBack: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "email" });
      if (error) throw error;
      // AuthProvider picks up the new session and the dashboard renders.
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(/expired|invalid/i.test(message) ? "That code is wrong or has expired. Check the latest email, or send a new code." : message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    const { error } = await supabase.auth.resend({ type: "signup", email });
    if (error) setError(error.message);
    else setInfo("We sent a new code. Use the code from the newest email.");
    setBusy(false);
  };

  return (
    <Stack component="form" spacing={2} onSubmit={verify} noValidate>
      {error && <Alert severity="error">{error}</Alert>}
      {info && <Alert severity="success">{info}</Alert>}
      <Typography variant="body2" color="text.secondary">
        We sent a confirmation code to <strong>{email}</strong>. Enter it here to finish creating your account.
      </Typography>
      <TextField
        label="Confirmation code"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))}
        required
        autoFocus
        slotProps={{ htmlInput: { inputMode: "numeric", autoComplete: "one-time-code", maxLength: 10 } }}
      />
      <Button type="submit" variant="contained" size="large" disabled={busy || !CODE.test(code)}>
        {busy ? "Checking…" : "Confirm and sign in"}
      </Button>
      <Stack direction="row" justifyContent="space-between">
        <Button size="small" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button size="small" onClick={() => void resend()} disabled={busy}>
          Send a new code
        </Button>
      </Stack>
    </Stack>
  );
}
