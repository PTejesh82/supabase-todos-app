import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { chatApi, type ChatMessage, type ChatMessagePage } from "../api";
import { supabase } from "../supabase";
import { DB_SCHEMA, messageFromRow, privateChannel } from "./realtime";

export interface ChatUser {
  userId: string;
  name: string;
}

/** "connecting" until the Realtime channel is joined; "offline" if it dropped (it retries). */
export type LiveStatus = "connecting" | "live" | "offline";

const TYPING_SEND_EVERY_MS = 2500;
const TYPING_SHOW_FOR_MS = 4000;

interface Feed {
  /** Oldest first */
  items: ChatMessage[];
  /** Older messages exist on the server */
  hasMore: boolean;
}
const EMPTY: Feed = { items: [], hasMore: false };

/** Merge messages by id, keeping them sorted oldest first. */
function merge(existing: ChatMessage[], incoming: ChatMessage[]) {
  if (incoming.length === 0) return existing;
  const map = new Map(existing.map((m) => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  return [...map.values()].sort((a, b) => a.id - b.id);
}

/** Apply the latest page: initial load, or catch-up after a reconnect. */
function applyLatest(feed: Feed, page: ChatMessagePage): Feed {
  if (feed.items.length === 0) return { items: page.items, hasMore: page.hasMore };
  const newestKnown = feed.items.at(-1)!.id;
  // Missed more than a page while offline: keep only the latest page so there's no silent gap.
  if (page.hasMore && page.items[0]!.id > newestKnown) return { items: page.items, hasMore: true };
  return { ...feed, items: merge(feed.items, page.items) };
}

/**
 * One chat room, live:
 * - messages: history from the API, then inserts/deletes from Realtime (postgres_changes)
 * - temporary rooms: no history; messages arrive only as Broadcasts from the API on the
 *   receive-only topic "chat:room:<id>:messages", and are lost on refresh
 * - online: who has the room open (Realtime Presence)
 * - typing: who is typing right now (Realtime Broadcast, never stored)
 */
export function useChatRoom(roomId: number | null, me: ChatUser, temporary = false) {
  const [feed, setFeed] = useState<Feed>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [online, setOnline] = useState<ChatUser[]>([]);
  const [typing, setTyping] = useState<Record<string, { name: string; until: number }>>({});

  const channelRef = useRef<RealtimeChannel | null>(null);
  const liveRef = useRef<RealtimeChannel | null>(null);
  // The room currently shown: responses for any other room are ignored.
  const roomRef = useRef(roomId);
  roomRef.current = roomId;
  const meRef = useRef(me);
  meRef.current = me;
  const lastTypingSent = useRef(0);

  const fetchLatest = useCallback(async (id: number) => {
    try {
      const page = await chatApi.messages(id);
      if (roomRef.current !== id) return;
      setFeed((f) => applyLatest(f, page));
      setError(null);
    } catch (e) {
      if (roomRef.current === id) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (roomRef.current === id) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setFeed(EMPTY);
    setOnline([]);
    setTyping({});
    setError(null);
    if (roomId === null) return;

    let cancelled = false;
    setLoading(true);
    setStatus("connecting");
    void fetchLatest(roomId);

    /** A message arrived: add it and clear its author's typing indicator. */
    const received = (msg: ChatMessage) => {
      setFeed((f) => ({ ...f, items: merge(f.items, [msg]) }));
      setTyping((prev) => {
        if (!prev[msg.userId]) return prev;
        const next = { ...prev };
        delete next[msg.userId];
        return next;
      });
    };

    // Temporary room: messages come only from the API's broadcasts. Browsers can listen on this
    // topic but not send on it, so a message's sender can't be faked.
    if (temporary) {
      void privateChannel(`chat:room:${roomId}:messages`).then((live) => {
        if (cancelled) return;
        liveRef.current = live;
        live
          .on("broadcast", { event: "message" }, ({ payload }) => {
            const msg = payload as ChatMessage;
            if (msg.roomId === roomId) received(msg);
          })
          .subscribe();
      });
    }

    void privateChannel(`chat:room:${roomId}`, meRef.current.userId).then((channel) => {
      if (cancelled) return;
      channelRef.current = channel;
      channel
        .on(
          "postgres_changes",
          { event: "INSERT", schema: DB_SCHEMA, table: "chat_messages", filter: `room_id=eq.${roomId}` },
          (p) => received(messageFromRow(p.new)),
        )
        // DELETE events can't be filtered by column; with RLS they carry only the primary key.
        .on("postgres_changes", { event: "DELETE", schema: DB_SCHEMA, table: "chat_messages" }, (p) => {
          const id = Number(p.old.id);
          setFeed((f) => (f.items.some((m) => m.id === id) ? { ...f, items: f.items.filter((m) => m.id !== id) } : f));
        })
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState<{ name: string }>();
          setOnline(
            Object.entries(state)
              .map(([userId, metas]) => ({ userId, name: metas.at(-1)?.name ?? "User" }))
              .sort((a, b) => a.name.localeCompare(b.name)),
          );
        })
        // The change feed can become ready a moment after SUBSCRIBED; catch up once it is,
        // so a message sent in between is never missed.
        .on("system", {}, (p: { extension?: string; status?: string }) => {
          if (p.extension === "postgres_changes" && p.status === "ok") void fetchLatest(roomId);
        })
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          const { userId, name } = payload as ChatUser;
          setTyping((prev) => ({ ...prev, [userId]: { name, until: Date.now() + TYPING_SHOW_FOR_MS } }));
        })
        .subscribe((s) => {
          if (s === "SUBSCRIBED") {
            setStatus("live");
            void channel.track({ name: meRef.current.name });
            // Catches messages sent before the subscription was ready or while the socket was down.
            void fetchLatest(roomId);
          } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
            setStatus("offline");
          }
        });
    });

    return () => {
      cancelled = true;
      const channel = channelRef.current;
      channelRef.current = null;
      if (channel) void supabase.removeChannel(channel);
      const live = liveRef.current;
      liveRef.current = null;
      if (live) void supabase.removeChannel(live);
    };
  }, [roomId, temporary, fetchLatest]);

  // Re-announce presence when the display name changes.
  useEffect(() => {
    if (status === "live") void channelRef.current?.track({ name: me.name });
  }, [me.name, status]);

  // Expire typing indicators.
  useEffect(() => {
    const t = setInterval(() => {
      setTyping((prev) => {
        const now = Date.now();
        const next = Object.fromEntries(Object.entries(prev).filter(([, v]) => v.until > now));
        return Object.keys(next).length === Object.keys(prev).length ? prev : next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const loadOlder = useCallback(async () => {
    const oldest = feed.items[0];
    if (roomId === null || !oldest || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await chatApi.messages(roomId, oldest.id);
      if (roomRef.current !== roomId) return;
      setFeed((f) => ({ items: merge(f.items, page.items), hasMore: page.hasMore }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingOlder(false);
    }
  }, [roomId, feed.items, loadingOlder]);

  /** Sends a message. Throws on failure so the composer can keep the text. */
  const send = useCallback(async (body: string) => {
    const id = roomRef.current;
    if (id === null) return;
    const msg = await chatApi.send(id, body);
    lastTypingSent.current = 0;
    // Show it right away; the Realtime copy is merged by id, so it never appears twice.
    if (roomRef.current === msg.roomId) setFeed((f) => ({ ...f, items: merge(f.items, [msg]) }));
  }, []);

  const remove = useCallback(async (id: number) => {
    await chatApi.deleteMessage(id);
    setFeed((f) => ({ ...f, items: f.items.filter((m) => m.id !== id) }));
  }, []);

  /** Call on every keystroke; sends at most one "typing" broadcast every few seconds. */
  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current < TYPING_SEND_EVERY_MS) return;
    lastTypingSent.current = now;
    void channelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: { userId: meRef.current.userId, name: meRef.current.name } satisfies ChatUser,
    });
  }, []);

  const typingNames = Object.entries(typing)
    .filter(([userId]) => userId !== me.userId)
    .map(([, v]) => v.name);

  return {
    messages: feed.items,
    hasMore: feed.hasMore,
    loading,
    loadingOlder,
    error,
    status,
    online,
    typingNames,
    loadOlder,
    send,
    remove,
    notifyTyping,
  };
}
