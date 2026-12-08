import { useCallback, useEffect, useRef, useState } from "react";
import { chatApi, type ChatRoom } from "../api";
import { supabase } from "../supabase";
import { DB_SCHEMA, privateChannel } from "./realtime";

const byId = (a: ChatRoom, b: ChatRoom) => a.id - b.id;

function upsert(rooms: ChatRoom[], room: ChatRoom) {
  return [...rooms.filter((r) => r.id !== room.id), room].sort(byId);
}

/**
 * All chat rooms with the signed-in user's access, kept live:
 * - new rooms appear for everyone
 * - owners see join requests arrive; requesters see approvals/declines
 * Membership events reach only the people RLS allows (the requester and the room owner).
 * `onNotice` receives a short message for those events, e.g. for a toast.
 */
export function useRooms(myUserId: string, onNotice: (message: string) => void) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const noticeRef = useRef(onNotice);
  noticeRef.current = onNotice;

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
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Several events can arrive together (e.g. room + owner row); reload once.
    const reloadSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 250);
    };
    const roomName = (id: number) => roomsRef.current.find((r) => r.id === id)?.name ?? "a room";

    void load();
    void privateChannel("chat:rooms").then((ch) => {
      if (cancelled) return;
      channel = ch
        .on("postgres_changes", { event: "INSERT", schema: DB_SCHEMA, table: "chat_rooms" }, reloadSoon)
        .on("postgres_changes", { event: "*", schema: DB_SCHEMA, table: "chat_room_members" }, (p) => {
          reloadSoon();
          if (p.eventType === "DELETE") return;
          const row = p.new as { room_id: number; user_id: string; status: string; role: string; member_name: string };
          const room = `#${roomName(Number(row.room_id))}`;
          if (row.user_id === myUserId) {
            if (p.eventType === "UPDATE" && row.status === "APPROVED") noticeRef.current(`You're in! You can now chat in ${room}`);
            if (p.eventType === "UPDATE" && row.status === "DECLINED") noticeRef.current(`Your request to join ${room} was declined`);
          } else if (row.status === "PENDING") {
            noticeRef.current(`${row.member_name} wants to join ${room}`);
          }
        })
        .subscribe((status) => {
          // After a reconnect, refetch so changes made while offline show up.
          if (status === "SUBSCRIBED") void load();
        });
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [load, myUserId]);

  const createRoom = useCallback(async (name: string, temporary = false) => {
    const room = await chatApi.createRoom(name, temporary);
    setRooms((prev) => upsert(prev, room));
    return room;
  }, []);

  const requestToJoin = useCallback(async (roomId: number) => {
    const room = await chatApi.join(roomId);
    setRooms((prev) => upsert(prev, room));
  }, []);

  return { rooms, loading, error, createRoom, requestToJoin, reload: load };
}
