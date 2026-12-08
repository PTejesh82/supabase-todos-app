-- CreateTable
CREATE TABLE "chat_rooms" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" SERIAL NOT NULL,
    "room_id" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chat_rooms_name_key" ON "chat_rooms"("name");

-- CreateIndex
CREATE INDEX "chat_messages_room_id_id_idx" ON "chat_messages"("room_id", "id");

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "chat_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Schema only. The default #general room is data: it's created by the data step
-- (prisma/data/chat.ts, `npm run db:data`), which runs after `prisma migrate deploy`.

-- ---------------------------------------------------------------------------------------------
-- Supabase Realtime (hand-written; Prisma does not model publications, RLS or grants)
--
-- The API (Prisma, connecting as the table owner) does all writes. Browsers only *receive* row
-- changes through Realtime's postgres_changes, which checks RLS with the user's JWT, so the
-- "authenticated" role needs SELECT plus a policy. The app schema is still NOT exposed through
-- Supabase's Data API, so these grants do not open a REST endpoint.
--
-- Every block checks that the Supabase objects exist, so this migration also runs in a plain
-- Postgres database (e.g. Prisma's shadow database during `prisma migrate dev`).
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "chat_rooms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chat_messages" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO authenticated', current_schema());
    GRANT SELECT ON "chat_rooms", "chat_messages" TO authenticated;
    CREATE POLICY "chat_rooms: signed-in users can read" ON "chat_rooms"
      FOR SELECT TO authenticated USING (true);
    CREATE POLICY "chat_messages: signed-in users can read" ON "chat_messages"
      FOR SELECT TO authenticated USING (true);
  END IF;

  -- Stream inserts/deletes of these tables to Realtime subscribers.
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I.chat_rooms, %I.chat_messages',
                   current_schema(), current_schema());
  END IF;

  -- Private Realtime channels ("chat:..." topics) for presence and typing indicators:
  -- only signed-in users may join, listen and send.
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    CREATE POLICY "chat channels: signed-in users can receive" ON realtime.messages
      FOR SELECT TO authenticated USING (realtime.topic() LIKE 'chat:%');
    CREATE POLICY "chat channels: signed-in users can send" ON realtime.messages
      FOR INSERT TO authenticated WITH CHECK (realtime.topic() LIKE 'chat:%');
  END IF;
END
$$;
