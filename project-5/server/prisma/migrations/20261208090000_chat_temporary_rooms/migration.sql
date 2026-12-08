-- AlterTable
ALTER TABLE "chat_rooms" ADD COLUMN     "temporary" BOOLEAN NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------------------------
-- Temporary rooms: messages are never stored. The API checks access, stamps the verified sender
-- and broadcasts each message on the topic "chat:room:<id>:messages" (server secret key, so it
-- bypasses these policies).
--
-- That topic is RECEIVE-ONLY for browsers: room members may listen, nobody may send. The send
-- policy ("chat channels: room members can send") uses chat_can_use_topic(), which doesn't match
-- ":messages" topics, so a browser can't forge a message with someone else's name.
--
-- Supabase-only, so skipped in a plain Postgres database (Prisma's shadow database).
-- ---------------------------------------------------------------------------------------------
DO $$
DECLARE
  s text := current_schema();
BEGIN
  IF to_regprocedure('auth.uid()') IS NULL OR to_regclass('realtime.messages') IS NULL THEN
    RETURN;
  END IF;

  -- May the current user receive on this topic? Same as chat_can_use_topic(), plus the
  -- receive-only "chat:room:<id>:messages" topic for people who may use that room.
  EXECUTE format($f$
    CREATE FUNCTION %1$I.chat_can_receive_topic(p_topic text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $body$
      SELECT CASE
        WHEN p_topic ~ '^chat:room:[0-9]{1,9}:messages$' THEN %1$I.chat_can_use_room(split_part(p_topic, ':', 3)::integer)
        ELSE %1$I.chat_can_use_topic(p_topic)
      END
    $body$
  $f$, s);

  EXECUTE format('REVOKE ALL ON FUNCTION %1$I.chat_can_receive_topic(text) FROM PUBLIC', s);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %1$I.chat_can_receive_topic(text) TO authenticated', s);

  DROP POLICY IF EXISTS "chat channels: room members can receive" ON realtime.messages;
  EXECUTE format($f$
    CREATE POLICY "chat channels: room members can receive" ON realtime.messages
      FOR SELECT TO authenticated USING (%1$I.chat_can_receive_topic(realtime.topic()))
  $f$, s);
END
$$;
