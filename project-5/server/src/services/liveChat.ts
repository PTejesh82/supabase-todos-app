/**
 * Delivery for temporary chat rooms: messages go out over Supabase Realtime Broadcast and are
 * never stored.
 *
 * The topic "chat:room:<id>:messages" is receive-only for browsers (migration
 * 20261208090000_chat_temporary_rooms), so only this server can send on it. It uses the secret key,
 * which must therefore stay server-side (SUPABASE_SECRET_KEY, never a VITE_ variable).
 */
import { randomInt } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "../errors";
import type { ChatMessageDto } from "../models";

export const TEMPORARY_MESSAGE_EVENT = "message";
export const temporaryTopic = (roomId: number) => `chat:room:${roomId}:messages`;

let client: SupabaseClient | undefined;

function realtimeClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new HttpError(503, "Temporary rooms aren't available: the server has no SUPABASE_SECRET_KEY");
  }
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/**
 * Id for a message that is never stored: increases with time (the client sorts by id) and is
 * unique enough for one room's live feed.
 */
export const temporaryMessageId = () => Date.now() * 1000 + randomInt(1000);

/** Sends the message to everyone who has the room open right now. Nothing is stored. */
export async function broadcastTemporaryMessage(message: ChatMessageDto): Promise<void> {
  const supabase = realtimeClient();
  const channel = supabase.channel(temporaryTopic(message.roomId), { config: { private: true } });
  try {
    const result = await channel.httpSend(TEMPORARY_MESSAGE_EVENT, message, { timeout: 5000 });
    if (!result.success) throw new HttpError(502, `Couldn't deliver the message (${result.status}): ${result.error}`);
  } finally {
    await supabase.removeChannel(channel);
  }
}
