import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see client/.env.example)");
}

// Persists the session in localStorage and refreshes the access token automatically.
export const supabase = createClient(url, key);

/**
 * A short-lived client that keeps its session in memory only. The MFA sign-in uses it so the app
 * never sees a session until the 6-digit code has been verified; the verified session is then
 * handed to `supabase` with setSession().
 */
export const createIsolatedAuthClient = () =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sb-mfa-login" },
  });
