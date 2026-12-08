import { useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  IconButton,
  InputAdornment,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import Insights from "@mui/icons-material/Insights";
import Key from "@mui/icons-material/Key";
import { supabase } from "../supabase";
import PhoneLogin from "./PhoneLogin";
import MfaLogin from "./MfaLogin";
import { passkeyErrorMessage, passkeysSupported } from "./passkeys";

type Mode = "signin" | "signup" | "mfa";
type Method = "email" | "phone";
const MIN_PASSWORD = 6;

export default function LoginPage() {
  const [method, setMethod] = useState<Method>("email");
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  /** Browser shows its passkey picker; on success AuthProvider gets the session. */
  const signInWithPasskey = async () => {
    setPasskeyBusy(true);
    setPasskeyError(null);
    try {
      const { error } = await supabase.auth.signInWithPasskey();
      if (error) throw error;
    } catch (err) {
      setPasskeyError(passkeyErrorMessage(err, "signin"));
    } finally {
      setPasskeyBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        // AuthProvider picks up the new session and the dashboard renders.
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          // Email confirmation is on for this project
          setInfo("Account created. Check your email for a confirmation link, then sign in.");
          setMode("signin");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        bgcolor: "background.default",
        px: 2,
      }}
    >
      <Card variant="outlined" sx={{ width: "100%", maxWidth: 400 }}>
        <CardContent sx={{ p: 4 }}>
          <Stack spacing={1} alignItems="center" sx={{ mb: 2 }}>
            <Insights color="primary" sx={{ fontSize: 40 }} />
            <Typography variant="h5" fontWeight={700}>
              Sales Dashboard
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {method === "phone"
                ? "Sign in with a code sent to your phone"
                : mode === "signin"
                  ? "Sign in to continue"
                  : mode === "mfa"
                    ? "Sign in with your authenticator app code"
                    : "Create an account"}
            </Typography>
          </Stack>

          <ToggleButtonGroup
            value={method}
            exclusive
            fullWidth
            size="small"
            onChange={(_, v: Method | null) => {
              if (v) {
                setMethod(v);
                setError(null);
                setInfo(null);
              }
            }}
            sx={{ mb: 2 }}
          >
            <ToggleButton value="email">Email</ToggleButton>
            <ToggleButton value="phone">Phone</ToggleButton>
          </ToggleButtonGroup>

          {method === "phone" ? (
            <PhoneLogin />
          ) : (
            <>
              <Tabs
                value={mode}
                onChange={(_, v: Mode) => {
                  setMode(v);
                  setError(null);
                }}
                variant="fullWidth"
                sx={{ mb: 3 }}
              >
                <Tab value="signin" label="Sign in" />
                <Tab value="signup" label="Sign up" />
                <Tab value="mfa" label="MFA" />
              </Tabs>

              {mode === "mfa" ? (
                <MfaLogin />
              ) : (

              <Stack component="form" spacing={2} onSubmit={submit} noValidate>
                {error && <Alert severity="error">{error}</Alert>}
                {info && <Alert severity="success">{info}</Alert>}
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
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  helperText={mode === "signup" ? `At least ${MIN_PASSWORD} characters` : undefined}
                  slotProps={{
                    input: {
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            onClick={() => setShowPassword((s) => !s)}
                            edge="end"
                          >
                            {showPassword ? <VisibilityOff /> : <Visibility />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    },
                  }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={busy || !email || password.length < (mode === "signup" ? MIN_PASSWORD : 1)}
                >
                  {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
                </Button>
              </Stack>
              )}
            </>
          )}

          {passkeysSupported() && (
            <>
              <Divider sx={{ my: 3 }}>
                <Typography variant="caption" color="text.secondary">
                  or
                </Typography>
              </Divider>
              {passkeyError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {passkeyError}
                </Alert>
              )}
              <Button
                fullWidth
                variant="outlined"
                size="large"
                startIcon={<Key />}
                onClick={() => void signInWithPasskey()}
                disabled={passkeyBusy}
              >
                {passkeyBusy ? "Waiting for your device…" : "Sign in with a passkey"}
              </Button>
              <Typography variant="caption" color="text.secondary" display="block" textAlign="center" sx={{ mt: 1 }}>
                Add a passkey from the key icon after signing in.
              </Typography>
            </>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
