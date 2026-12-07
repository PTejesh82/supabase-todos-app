import { useState, type FormEvent } from "react";
import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import { supabase } from "../supabase";

/** Normalise user input to E.164 ("+" followed by digits), which Supabase requires. */
function toE164(input: string): string {
  const digits = input.replace(/[^\d]/g, "");
  return digits ? `+${digits}` : "";
}

/**
 * Passwordless sign-in by SMS code. Step 1 sends a one-time code to the phone; step 2 verifies it.
 * The same flow signs up new numbers, so there is no separate "create account" step.
 */
export default function PhoneLogin() {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const e164 = toE164(phone);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (e?: FormEvent) => {
    e?.preventDefault();
    return run(async () => {
      const { error } = await supabase.auth.signInWithOtp({ phone: e164 });
      if (error) throw error;
      setCodeSent(true);
      setCode("");
    });
  };

  const verifyCode = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      const { error } = await supabase.auth.verifyOtp({ phone: e164, token: code.trim(), type: "sms" });
      if (error) throw error;
      // AuthProvider picks up the new session and the dashboard renders.
    });
  };

  if (!codeSent) {
    return (
      <Stack component="form" spacing={2} onSubmit={sendCode} noValidate>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField
          label="Phone number"
          type="tel"
          autoComplete="tel"
          placeholder="+1 555 555 0100"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          helperText="Include the country code, e.g. +91 or +1"
          required
          autoFocus
        />
        <Button type="submit" variant="contained" size="large" disabled={busy || e164.length < 8}>
          {busy ? "Sending…" : "Send code"}
        </Button>
      </Stack>
    );
  }

  return (
    <Stack component="form" spacing={2} onSubmit={verifyCode} noValidate>
      {error && <Alert severity="error">{error}</Alert>}
      <Typography variant="body2" color="text.secondary">
        We sent a 6-digit code to <strong>{e164}</strong>.
      </Typography>
      <TextField
        label="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        required
        autoFocus
      />
      <Button type="submit" variant="contained" size="large" disabled={busy || code.length !== 6}>
        {busy ? "Verifying…" : "Verify and sign in"}
      </Button>
      <Stack direction="row" justifyContent="space-between">
        <Button size="small" onClick={() => setCodeSent(false)} disabled={busy}>
          Change number
        </Button>
        <Button size="small" onClick={() => void sendCode()} disabled={busy}>
          Resend code
        </Button>
      </Stack>
    </Stack>
  );
}
