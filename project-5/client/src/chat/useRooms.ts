import { useCallback, useEffect, useState } from "react";
import { chatApi, type ChatRoom } from "../api";
import { supabase } from "../supabase";
import { DB_SCHEMA, privateChannel, roomFromRow } from "./realtime";

const byId = (a: ChatRoom, b: ChatRoom) => a.id - b.id;

function upsert(rooms: ChatRoom[], room: ChatRoom) {
  return rooms.some((r) => r.id === room.id) ? rooms : [...rooms, room].sort(byId);
}

/** All chat rooms, kept live: rooms created by anyone appear without a reload. */
export function useRooms() {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRooms(await chatApi.rooms());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let channel: Awaited<ReturnType<typeof privateChannel>> | undefined;

    void load();
    void privateChannel("chat:rooms").then((ch) => {
      if (cancelled) return;
      channel = ch
        .on("postgres_changes", { event: "INSERT", schema: DB_SCHEMA, table: "chat_rooms" }, (p) =>
          setRooms((prev) => upsert(prev, roomFromRow(p.new))),
        )
        .subscribe((status) => {
          // After a reconnect, refetch so rooms created while offline show up.
          if (status === "SUBSCRIBED") void load();
        });
    });

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [load]);

  const createRoom = useCallback(async (name: string) => {
    const room = await chatApi.createRoom(name);
    setRooms((prev) => upsert(prev, room));
    return room;
  }, []);

  return { rooms, loading, error, createRoom };
}
