import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import PhonelinkLock from "@mui/icons-material/PhonelinkLock";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import type { Factor } from "@supabase/supabase-js";
import { supabase } from "../supabase";

interface Setup {
  factorId: string;
  qrCode: string;
  secret: string;
}

const errorText = (e: unknown) => {
  const message = e instanceof Error ? e.message : String(e);
  if (/aal2|AAL2/.test(message)) {
    return "For security, this needs a session signed in with your code. Sign out and use the MFA tab, then try again.";
  }
  if (/invalid totp|mfa_verification_failed/i.test(message)) return "That code is wrong or expired. Try the current code.";
  return message;
};

/** Set up, list and remove authenticator apps (TOTP) for two-step sign-in. */
export default function MfaDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError) setError(errorText(listError));
    else setFactors(data.totp);
  }, []);

  /** Drop setups that were started but never confirmed (they'd block a new one). */
  const removeUnverified = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) {
      if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setInfo(null);
    setSetup(null);
    setCode("");
    setFactors(null);
    void load();
  }, [open, load]);

  const startSetup = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await removeUnverified();
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Authenticator app ${new Date().toLocaleString()}`,
      });
      if (enrollError) throw enrollError;
      setSetup({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmSetup = async (e: FormEvent) => {
    e.preventDefault();
    if (!setup) return;
    setBusy(true);
    setError(null);
    try {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup.factorId, code });
      if (verifyError) throw verifyError;
      setSetup(null);
      setCode("");
      setInfo("Authenticator app added. You can now sign in with the MFA tab.");
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const cancelSetup = async () => {
    if (setup) await supabase.auth.mfa.unenroll({ factorId: setup.factorId }).catch(() => {});
    setSetup(null);
    setCode("");
  };

  const remove = async (f: Factor) => {
    if (!window.confirm(`Remove ${f.friendly_name || "this authenticator app"}? Its codes will stop working.`)) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId: f.id });
    if (unenrollError) setError(errorText(unenrollError));
    else await load();
    setBusy(false);
  };

  const close = () => {
    void cancelSetup();
    onClose();
  };

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle>Two-step verification</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Use an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) to get a
          6-digit code that changes every 30 seconds. Then sign in on the <b>MFA</b> tab with your email,
          password and that code. The normal Sign in tab keeps working too.
        </Typography>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {info && (
          <Alert severity="success" sx={{ mb: 2 }}>
            {info}
          </Alert>
        )}

        {setup ? (
          <Box component="form" onSubmit={(e) => void confirmSetup(e)}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              1. Scan this QR code with your authenticator app
            </Typography>
            <Box sx={{ display: "flex", justifyContent: "center", mb: 1 }}>
              <Box
                component="img"
                src={setup.qrCode}
                alt="QR code for your authenticator app"
                sx={{ width: 200, height: 200, bgcolor: "#fff", p: 1, borderRadius: 1 }}
              />
            </Box>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2, textAlign: "center" }}>
              Can't scan? Enter this key in the app:{" "}
              <Box component="span" sx={{ fontFamily: "monospace", userSelect: "all", wordBreak: "break-all" }}>
                {setup.secret}
              </Box>
            </Typography>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              2. Enter the 6-digit code the app shows
            </Typography>
            <Box sx={{ display: "flex", gap: 1 }}>
              <TextField
                size="small"
                label="6-digit code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                autoFocus
                slotProps={{ htmlInput: { inputMode: "numeric", autoComplete: "one-time-code", maxLength: 6 } }}
              />
              <Button type="submit" variant="contained" disabled={busy || code.length !== 6}>
                Confirm
              </Button>
              <Button onClick={() => void cancelSetup()} disabled={busy}>
                Cancel
              </Button>
            </Box>
          </Box>
        ) : factors === null && !error ? (
          <CircularProgress size={24} />
        ) : factors?.length ? (
          <List disablePadding>
            {factors.map((f) => (
              <ListItem
                key={f.id}
                disableGutters
                secondaryAction={
                  <Tooltip title="Remove">
                    <span>
                      <IconButton edge="end" aria-label="Remove authenticator app" onClick={() => void remove(f)} disabled={busy}>
                        <DeleteOutline />
                      </IconButton>
                    </span>
                  </Tooltip>
                }
              >
                <ListItemIcon sx={{ minWidth: 40 }}>
                  <PhonelinkLock />
                </ListItemIcon>
                <ListItemText
                  primary={f.friendly_name || "Authenticator app"}
                  secondary={`Added ${new Date(f.created_at).toLocaleDateString()}`}
                />
              </ListItem>
            ))}
          </List>
        ) : (
          <Typography color="text.secondary">No authenticator app set up yet.</Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Close</Button>
        {!setup && (
          <Button variant="contained" onClick={() => void startSetup()} disabled={busy}>
            {factors?.length ? "Add another app" : "Set up authenticator app"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
