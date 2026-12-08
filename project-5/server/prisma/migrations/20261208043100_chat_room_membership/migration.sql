-- CreateEnum
CREATE TYPE "ChatMemberRole" AS ENUM ('OWNER', 'MEMBER');

-- CreateEnum
CREATE TYPE "ChatMemberStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- AlterTable
ALTER TABLE "chat_rooms" ADD COLUMN     "requires_approval" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "chat_room_members" (
    "room_id" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "ChatMemberRole" NOT NULL DEFAULT 'MEMBER',
    "status" "ChatMemberStatus" NOT NULL DEFAULT 'PENDING',
    "member_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chat_room_members_pkey" PRIMARY KEY ("room_id","user_id")
);

-- CreateIndex
CREATE INDEX "chat_room_members_user_id_idx" ON "chat_room_members"("user_id");

-- AddForeignKey
ALTER TABLE "chat_room_members" ADD CONSTRAINT "chat_room_members_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "chat_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- #general stays open to everyone signed in; every other room needs the owner's approval.
UPDATE "chat_rooms" SET "requires_approval" = false WHERE "name" = 'general';

-- Existing rooms: their creator becomes the owner (approved). The name is refined below.
INSERT INTO "chat_room_members" ("room_id", "user_id", "role", "status", "member_name", "updated_at")
SELECT "id", "created_by", 'OWNER', 'APPROVED', 'Owner', CURRENT_TIMESTAMP
FROM "chat_rooms" WHERE "created_by" IS NOT NULL
ON CONFLICT DO NOTHING;

ALTER TABLE "chat_room_members" ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------
-- Supabase-only part: access checks used by RLS (live message delivery) and by the private
-- Realtime channels (presence + typing). Skipped in a plain Postgres database such as Prisma's
-- shadow database, which has no auth/realtime schemas.
--
-- The helper functions are SECURITY DEFINER so policies can read chat_room_members without
-- giving browsers access to it, and so the policies don't recurse into each other.
-- ---------------------------------------------------------------------------------------------
DO $$
DECLARE
  s text := current_schema();
BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    EXECUTE format($f$
      UPDATE %1$I.chat_room_members m
      SET member_name = COALESCE(NULLIF(u.raw_user_meta_data->>'display_name', ''), split_part(u.email, '@', 1), 'Owner')
      FROM auth.users u WHERE u.id = m.user_id AND m.member_name = 'Owner'
    $f$, s);
  END IF;

  IF to_regprocedure('auth.uid()') IS NULL THEN
    RETURN;
  END IF;

  -- May the current user read and post in this room?
  EXECUTE format($f$
    CREATE FUNCTION %1$I.chat_can_use_room(p_room_id integer) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $body$
      SELECT EXISTS (
        SELECT 1 FROM %1$I.chat_rooms r
        WHERE r.id = p_room_id
          AND (NOT r.requires_approval OR EXISTS (
            SELECT 1 FROM %1$I.chat_room_members m
            WHERE m.room_id = r.id AND m.user_id = auth.uid() AND m.status = 'APPROVED'))
      )
    $body$
  $f$, s);

  -- Is the current user the owner of this room?
  EXECUTE format($f$
    CREATE FUNCTION %1$I.chat_is_room_owner(p_room_id integer) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $body$
      SELECT EXISTS (
        SELECT 1 FROM %1$I.chat_room_members m
        WHERE m.room_id = p_room_id AND m.user_id = auth.uid() AND m.role = 'OWNER')
    $body$
  $f$, s);

  -- May the current user join this Realtime topic? "chat:rooms" (room list + own requests) is
  -- open to everyone signed in; "chat:room:<id>" only to people who may use that room.
  EXECUTE format($f$
    CREATE FUNCTION %1$I.chat_can_use_topic(p_topic text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $body$
      SELECT CASE
        WHEN p_topic = 'chat:rooms' THEN true
        WHEN p_topic ~ '^chat:room:[0-9]{1,9}$' THEN %1$I.chat_can_use_room(split_part(p_topic, ':', 3)::integer)
        ELSE false
      END
    $body$
  $f$, s);

  EXECUTE format('REVOKE ALL ON FUNCTION %1$I.chat_can_use_room(integer), %1$I.chat_is_room_owner(integer), %1$I.chat_can_use_topic(text) FROM PUBLIC', s);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %1$I.chat_can_use_room(integer), %1$I.chat_is_room_owner(integer), %1$I.chat_can_use_topic(text) TO authenticated', s);

  -- Messages: only delivered to people who may use the room (was: everyone signed in).
  DROP POLICY IF EXISTS "chat_messages: signed-in users can read" ON chat_messages;
  EXECUTE format($f$
    CREATE POLICY "chat_messages: room members can read" ON %1$I.chat_messages
      FOR SELECT TO authenticated USING (%1$I.chat_can_use_room(room_id))
  $f$, s);

  -- Memberships: you see your own rows; owners see every row of their rooms (join requests).
  GRANT SELECT ON chat_room_members TO authenticated;
  EXECUTE format($f$
    CREATE POLICY "chat_room_members: own rows and owned rooms" ON %1$I.chat_room_members
      FOR SELECT TO authenticated USING (user_id = auth.uid() OR %1$I.chat_is_room_owner(room_id))
  $f$, s);

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I.chat_room_members', s);
  END IF;

  -- Private channels: replace "any chat:* topic" with per-room checks.
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS "chat channels: signed-in users can receive" ON realtime.messages;
    DROP POLICY IF EXISTS "chat channels: signed-in users can send" ON realtime.messages;
    EXECUTE format($f$
      CREATE POLICY "chat channels: room members can receive" ON realtime.messages
        FOR SELECT TO authenticated USING (%1$I.chat_can_use_topic(realtime.topic()))
    $f$, s);
    EXECUTE format($f$
      CREATE POLICY "chat channels: room members can send" ON realtime.messages
        FOR INSERT TO authenticated WITH CHECK (%1$I.chat_can_use_topic(realtime.topic()))
    $f$, s);
  END IF;
END
$$;
