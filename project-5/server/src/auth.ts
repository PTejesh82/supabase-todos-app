/**
 * tsoa authentication module: verifies Supabase Auth access tokens (JWTs).
 *
 * Supabase signs user tokens with an asymmetric key (ES256/RS256) and publishes the public
 * key at <SUPABASE_URL>/auth/v1/.well-known/jwks.json, so the server only needs the project URL,
 * never a shared secret. Keys are fetched once and cached by `jose`.
 *
 * Usage in a controller:  @Security("supabase")            -> any signed-in user
 *                         @Security("supabase", ["admin"]) -> user whose app_metadata.role is "admin"
 */
import type { Request } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { HttpError } from "./errors";

export const SECURITY_SCHEME = "supabase";

export interface AuthUser {
  /** Supabase user id (auth.users.id) */
  id: string;
  email?: string;
  /** Phone number (digits, no "+"), set for SMS sign-ins */
  phone?: string;
  /** Postgres role from the token, normally "authenticated" */
  role: string;
  /** Server-controlled metadata (set via the admin API / SQL), safe to use for authorization */
  appMetadata: Record<string, unknown>;
  /** User-editable metadata (supabase.auth.updateUser). Never use it for authorization. */
  userMetadata: Record<string, unknown>;
}

/**
 * Name shown to other users (chat). Never exposes a full email address or phone number:
 * user_metadata.display_name if set, else the part of the email before "@", else "User ••1234".
 */
export function displayName(user: AuthUser): string {
  const custom = user.userMetadata.display_name;
  if (typeof custom === "string" && custom.trim()) return custom.trim().slice(0, 40);
  if (user.email) return user.email.split("@")[0].slice(0, 40);
  if (user.phone) return `User ••${user.phone.slice(-4)}`;
  return "User";
}

export type AuthenticatedRequest = Request & { user: AuthUser };

let cached: { issuer: string; jwks: ReturnType<typeof createRemoteJWKSet> } | undefined;

function getVerifier() {
  if (!cached) {
    const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
    if (!url) throw new Error("SUPABASE_URL is not set");
    const issuer = `${url}/auth/v1`;
    cached = { issuer, jwks: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) };
  }
  return cached;
}

export async function verifySupabaseToken(token: string): Promise<AuthUser> {
  const { issuer, jwks } = getVerifier();
  const { payload } = await jwtVerify(token, jwks, { issuer, audience: "authenticated" });
  if (!payload.sub) throw new Error("Token has no subject");
  return {
    id: payload.sub,
    email: typeof payload.email === "string" && payload.email ? payload.email : undefined,
    phone: typeof payload.phone === "string" && payload.phone ? payload.phone : undefined,
    role: String(payload.role ?? ""),
    appMetadata: (payload.app_metadata as Record<string, unknown>) ?? {},
    userMetadata: (payload.user_metadata as Record<string, unknown>) ?? {},
  };
}

/** Called by tsoa's generated routes for every @Security-protected endpoint. */
export async function expressAuthentication(
  request: Request,
  securityName: string,
  scopes: string[] = [],
): Promise<AuthUser> {
  if (securityName !== SECURITY_SCHEME) {
    throw new HttpError(500, `Unknown security scheme: ${securityName}`);
  }

  const match = request.headers.authorization?.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError(401, "Missing bearer token");

  let user: AuthUser;
  try {
    user = await verifySupabaseToken(match[1]);
  } catch {
    throw new HttpError(401, "Invalid or expired token");
  }

  if (scopes.length > 0 && !scopes.includes(String(user.appMetadata.role ?? ""))) {
    throw new HttpError(403, "You do not have permission to do this");
  }
  return user;
}
