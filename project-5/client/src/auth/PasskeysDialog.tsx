import { useCallback, useEffect, useState } from "react";
import {
  Alert,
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
  Tooltip,
  Typography,
} from "@mui/material";
import Key from "@mui/icons-material/Key";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import Add from "@mui/icons-material/Add";
import type { PasskeyListItem } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import { passkeyErrorMessage, passkeysSupported } from "./passkeys";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Lists the signed-in user's passkeys and lets them add or remove one. */
export default function PasskeysDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [passkeys, setPasskeys] = useState<PasskeyListItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const supported = passkeysSupported();

  const load = useCallback(async () => {
    const { data, error: listError } = await supabase.auth.passkey.list();
    if (listError) setError(listError.message);
    else setPasskeys(data ?? []);
  }, []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setInfo(null);
    setPasskeys(null);
    void load();
  }, [open, load]);

  const add = async () => {
    setBusy("add");
    setError(null);
    setInfo(null);
    try {
      // Opens the browser / OS prompt (Face ID, Touch ID, Windows Hello, security key...).
      const { data, error: regError } = await supabase.auth.registerPasskey();
      if (regError) throw regError;
      if (!data) throw new Error("Supabase didn't confirm the new passkey. Please try again.");
      setInfo("Passkey added. Next time, choose “Sign in with a passkey”.");
      await load();
    } catch (e) {
      const message = passkeyErrorMessage(e, "add");
      if (message) setError(message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (pk: PasskeyListItem) => {
    if (!window.confirm(`Remove ${pk.friendly_name || "this passkey"}? You won't be able to sign in with it any more.`)) return;
    setBusy(pk.id);
    setError(null);
    setInfo(null);
    const { error: delError } = await supabase.auth.passkey.delete({ passkeyId: pk.id });
    if (delError) setError(delError.message);
    else setPasskeys((prev) => prev?.filter((p) => p.id !== pk.id) ?? null);
    setBusy(null);
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Passkeys</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Sign in with your fingerprint, face or device PIN instead of a password. A passkey works only on
          this website, so it can't be phished. Your password and phone sign-in keep working.
        </Typography>
        {!supported && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            This browser can't use passkeys here. They need a recent browser and a secure (https) address.
          </Alert>
        )}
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

        {passkeys === null && !error ? (
          <CircularProgress size={24} />
        ) : passkeys?.length === 0 ? (
          <Typography color="text.secondary">You haven't added a passkey yet.</Typography>
        ) : (
          <List disablePadding>
            {passkeys?.map((pk) => (
              <ListItem
                key={pk.id}
                disableGutters
                secondaryAction={
                  <Tooltip title="Remove passkey">
                    <span>
                      <IconButton edge="end" aria-label="Remove passkey" onClick={() => void remove(pk)} disabled={busy !== null}>
                        <DeleteOutline />
                      </IconButton>
                    </span>
                  </Tooltip>
                }
              >
                <ListItemIcon sx={{ minWidth: 40 }}>
                  <Key />
                </ListItemIcon>
                <ListItemText
                  primary={pk.friendly_name || "Passkey"}
                  secondary={`Added ${when(pk.created_at)}${pk.last_used_at ? ` · last used ${when(pk.last_used_at)}` : " · never used"}`}
                />
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button variant="contained" startIcon={<Add />} onClick={() => void add()} disabled={!supported || busy !== null}>
          {busy === "add" ? "Waiting for your device…" : "Add a passkey"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
