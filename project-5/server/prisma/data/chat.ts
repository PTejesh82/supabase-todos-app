/**
 * Data step for the chat migrations (20261208040000_chat, 20261208043100_chat_room_membership).
 *
 * The migrations only change the schema (tables, RLS, Realtime). This script fills in the rows:
 *   1. the default #general room, open to everyone signed in (no approval);
 *   2. every room's creator as its approved OWNER, named from Supabase Auth.
 *
 * Safe to run any number of times: it only changes rows that still need it.
 * Run after `prisma migrate deploy`:  npm run db:data
 * Production:  npx dotenv -e .env.production -- npm run db:data
 */
import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";
import { displayName } from "../../src/auth";

const prisma = new PrismaClient();

/** Admin (secret key) client, created only if a name has to be looked up. Server-side only. */
let admin: SupabaseClient | undefined;
function adminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY to look up room owners' names.");
  }
  admin ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/** Same name the API shows in chat: display_name, else the part of the email before "@". */
async function ownerName(userId: string): Promise<string> {
  const { data, error } = await adminClient().auth.admin.getUserById(userId);
  if (error || !data.user) return "Owner";
  const u = data.user;
  return displayName({
    id: u.id,
    email: u.email,
    phone: u.phone,
    role: u.role ?? "authenticated",
    appMetadata: u.app_metadata ?? {},
    userMetadata: u.user_metadata ?? {},
  });
}

/** 1. #general exists and is open to everyone signed in. */
async function generalRoom() {
  const general = await prisma.chatRoom.findUnique({ where: { name: "general" } });
  if (!general) {
    await prisma.chatRoom.create({ data: { name: "general", requiresApproval: false } });
    console.log("  created #general");
  } else if (general.requiresApproval) {
    await prisma.chatRoom.update({ where: { id: general.id }, data: { requiresApproval: false } });
    console.log("  opened #general (no approval needed)");
  } else {
    console.log("  #general already set up");
  }
}

/** 2. Each room's creator is its approved owner. */
async function roomOwners() {
  const rooms = await prisma.chatRoom.findMany({
    where: { createdBy: { not: null } },
    select: { id: true, name: true, createdBy: true, members: { select: { userId: true } } },
  });

  let added = 0;
  for (const room of rooms) {
    const creator = room.createdBy!;
    if (room.members.some((m) => m.userId === creator)) continue;
    await prisma.chatRoomMember.create({
      data: { roomId: room.id, userId: creator, role: "OWNER", status: "APPROVED", memberName: await ownerName(creator) },
    });
    added++;
    console.log(`  #${room.name}: added its creator as owner`);
  }

  // Owners added by an older version of the migration, still with the placeholder name.
  const placeholders = await prisma.chatRoomMember.findMany({ where: { role: "OWNER", memberName: "Owner" } });
  for (const m of placeholders) {
    const name = await ownerName(m.userId);
    if (name === "Owner") continue;
    await prisma.chatRoomMember.update({
      where: { roomId_userId: { roomId: m.roomId, userId: m.userId } },
      data: { memberName: name },
    });
    console.log(`  room ${m.roomId}: named its owner`);
  }

  if (added === 0 && placeholders.length === 0) console.log("  room owners already set up");
}

async function main() {
  console.log("Chat data:");
  await generalRoom();
  await roomOwners();
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
