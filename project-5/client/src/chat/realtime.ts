import type { User } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import type { ChatMessage, ChatRoom } from "../api";

/** Schema the chat tables live in (Prisma `?schema=app`). */
export const DB_SCHEMA = "app";

/**
 * A private Realtime channel. Topics must start with "chat:" (the RLS policies on
 * realtime.messages only let signed-in users join those). setAuth() hands Realtime the
 * current access token so it can check the policies.
 */
export async function privateChannel(topic: string, presenceKey?: string) {
  await supabase.realtime.setAuth();
  return supabase.channel(topic, {
    config: { private: true, ...(presenceKey ? { presence: { key: presenceKey } } : {}) },
  });
}

// Realtime delivers raw rows (snake_case columns); map them to the API's shapes.
export const messageFromRow = (r: Record<string, unknown>): ChatMessage => ({
  id: Number(r.id),
  roomId: Number(r.room_id),
  userId: String(r.user_id),
  authorName: String(r.author_name),
  body: String(r.body),
  createdAt: String(r.created_at),
});

export const roomFromRow = (r: Record<string, unknown>): ChatRoom => ({
  id: Number(r.id),
  name: String(r.name),
  createdAt: String(r.created_at),
});

/**
 * Same rule as the server's displayName(): never shows a full email or phone number.
 * user_metadata.display_name, else the email before "@", else "User ••1234".
 */
export function displayNameOf(user: User | null): string {
  const custom = user?.user_metadata?.display_name;
  if (typeof custom === "string" && custom.trim()) return custom.trim().slice(0, 40);
  if (user?.email) return user.email.split("@")[0].slice(0, 40);
  if (user?.phone) return `User ••${user.phone.slice(-4)}`;
  return "User";
}

/** Stable color per user id, for avatars. */
export function colorFor(userId: string): string {
  let h = 0;
  for (const ch of userId) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 45%)`;
}

export const initials = (name: string) =>
  name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || "?";
