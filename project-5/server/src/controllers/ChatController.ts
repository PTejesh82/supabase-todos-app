import {
  Body,
  Controller,
  Delete,
  Get,
  Path,
  Post,
  Query,
  Request,
  Response,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from "@tsoa/runtime";
import { Prisma, type ChatRoomMember } from "@prisma/client";
import { prisma } from "../db";
import { displayName, type AuthenticatedRequest, type AuthUser } from "../auth";
import { ConflictError, ForbiddenError, HttpError, NotFoundError, type ErrorResponse } from "../errors";
import { broadcastTemporaryMessage, temporaryMessageId } from "../services/liveChat";
import type {
  ChatJoinRequestDto,
  ChatMessageDto,
  ChatMessagePage,
  ChatRoomAccess,
  ChatRoomDto,
  CreateChatRoomRequest,
  SendChatMessageRequest,
} from "../models";

const MAX_STORED_ID = 2_147_483_647;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RoomRow = { id: number; name: string; createdAt: Date; requiresApproval: boolean; temporary: boolean };
type Membership = Pick<ChatRoomMember, "role" | "status"> | null | undefined;

function accessOf(room: RoomRow, member: Membership): ChatRoomAccess {
  if (member?.role === "OWNER") return "owner";
  if (!room.requiresApproval) return "open";
  if (!member) return "none";
  if (member.status === "APPROVED") return "member";
  return member.status === "PENDING" ? "pending" : "declined";
}

const canChat = (access: ChatRoomAccess) => access === "open" || access === "owner" || access === "member";

const toRoom = (room: RoomRow, access: ChatRoomAccess, pendingRequests = 0): ChatRoomDto => ({
  id: room.id,
  name: room.name,
  createdAt: room.createdAt,
  requiresApproval: room.requiresApproval,
  temporary: room.temporary,
  access,
  pendingRequests: access === "owner" ? pendingRequests : 0,
});

const toMessage = (m: ChatMessageDto): ChatMessageDto => ({
  id: m.id,
  roomId: m.roomId,
  userId: m.userId,
  authorName: m.authorName,
  body: m.body,
  createdAt: m.createdAt,
});

/** Loads a room plus the user's membership; 404 if the room doesn't exist. */
async function loadRoom(roomId: number, user: AuthUser) {
  const room = await prisma.chatRoom.findUnique({
    where: { id: roomId },
    include: { members: { where: { userId: user.id } } },
  });
  if (!room) throw new NotFoundError(`Room ${roomId} not found`);
  return { room, access: accessOf(room, room.members[0]) };
}

/** 403 unless the user may read and post in the room. Returns the room. */
async function requireChatAccess(roomId: number, user: AuthUser) {
  const { room, access } = await loadRoom(roomId, user);
  if (!canChat(access)) {
    throw new ForbiddenError(
      access === "pending" ? "Your request to join is waiting for the owner's approval" : "Join this room to see and send messages",
    );
  }
  return room;
}

async function requireOwner(roomId: number, user: AuthUser) {
  const { access } = await loadRoom(roomId, user);
  if (access !== "owner") throw new ForbiddenError("Only the room owner can do this");
}

/**
 * Chat rooms, membership and messages. Every write goes through here (validated, attributed to
 * the verified user); clients receive changes live from Supabase Realtime.
 *
 * #general is open to everyone signed in. Other rooms need the owner's approval: users see them
 * and can ask to join, but can't read or send messages until the owner approves.
 */
@Route("chat")
@Tags("Chat")
@Security("supabase")
@Response<ErrorResponse>(401, "Not signed in")
export class ChatController extends Controller {
  /** All rooms, oldest first, each with the caller's access level. */
  @Get("rooms")
  public async listRooms(@Request() req: AuthenticatedRequest): Promise<ChatRoomDto[]> {
    const rooms = await prisma.chatRoom.findMany({
      orderBy: { id: "asc" },
      include: {
        members: { where: { userId: req.user.id } },
        _count: { select: { members: { where: { status: "PENDING" } } } },
      },
    });
    return rooms.map((r) => toRoom(r, accessOf(r, r.members[0]), r._count.members));
  }

  /**
   * Creates a room owned by the caller. Others must ask to join and be approved.
   * With `temporary: true` messages are never stored (see sendMessage).
   */
  @Post("rooms")
  @SuccessResponse(201, "Created")
  @Response<ErrorResponse>(409, "A room with that name exists")
  @Response<ErrorResponse>(422, "Validation failed")
  public async createRoom(
    @Request() req: AuthenticatedRequest,
    @Body() body: CreateChatRoomRequest,
  ): Promise<ChatRoomDto> {
    try {
      const room = await prisma.chatRoom.create({
        data: {
          name: body.name,
          createdBy: req.user.id,
          requiresApproval: true,
          temporary: body.temporary ?? false,
          members: {
            create: { userId: req.user.id, role: "OWNER", status: "APPROVED", memberName: displayName(req.user) },
          },
        },
      });
      this.setStatus(201);
      return toRoom(room, "owner");
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw new ConflictError(`Room "${body.name}" already exists`);
      }
      throw e;
    }
  }

  /**
   * Asks the owner to let the caller into the room. Asking again after a decline is allowed.
   * Does nothing if the caller can already chat there or is already waiting.
   * @isInt roomId
   */
  @Post("rooms/{roomId}/join")
  @Response<ErrorResponse>(404, "Room not found")
  public async requestToJoin(@Request() req: AuthenticatedRequest, @Path() roomId: number): Promise<ChatRoomDto> {
    const { room, access } = await loadRoom(roomId, req.user);
    if (access !== "none" && access !== "declined") return toRoom(room, access);

    await prisma.chatRoomMember.upsert({
      where: { roomId_userId: { roomId, userId: req.user.id } },
      create: { roomId, userId: req.user.id, memberName: displayName(req.user) },
      update: { status: "PENDING", memberName: displayName(req.user) },
    });
    return toRoom(room, "pending");
  }

  /**
   * Join requests waiting for the owner, oldest first. Owner only.
   * @isInt roomId
   */
  @Get("rooms/{roomId}/requests")
  @Response<ErrorResponse>(403, "Not the owner")
  @Response<ErrorResponse>(404, "Room not found")
  public async listJoinRequests(
    @Request() req: AuthenticatedRequest,
    @Path() roomId: number,
  ): Promise<ChatJoinRequestDto[]> {
    await requireOwner(roomId, req.user);
    const pending = await prisma.chatRoomMember.findMany({
      where: { roomId, status: "PENDING" },
      orderBy: { updatedAt: "asc" },
    });
    return pending.map((m) => ({ userId: m.userId, name: m.memberName, requestedAt: m.updatedAt }));
  }

  /**
   * Lets the requester into the room. Owner only.
   * @isInt roomId
   */
  @Post("rooms/{roomId}/requests/{userId}/approve")
  @SuccessResponse(204, "Approved")
  @Response<ErrorResponse>(403, "Not the owner")
  @Response<ErrorResponse>(404, "No pending request")
  public async approveJoinRequest(
    @Request() req: AuthenticatedRequest,
    @Path() roomId: number,
    @Path() userId: string,
  ): Promise<void> {
    await this.decide(req.user, roomId, userId, "APPROVED");
  }

  /**
   * Turns the request down; the requester can't read or send messages. Owner only.
   * @isInt roomId
   */
  @Post("rooms/{roomId}/requests/{userId}/decline")
  @SuccessResponse(204, "Declined")
  @Response<ErrorResponse>(403, "Not the owner")
  @Response<ErrorResponse>(404, "No pending request")
  public async declineJoinRequest(
    @Request() req: AuthenticatedRequest,
    @Path() roomId: number,
    @Path() userId: string,
  ): Promise<void> {
    await this.decide(req.user, roomId, userId, "DECLINED");
  }

  private async decide(owner: AuthUser, roomId: number, userId: string, status: "APPROVED" | "DECLINED") {
    await requireOwner(roomId, owner);
    if (!UUID.test(userId)) throw new NotFoundError("No pending request from that user");
    const { count } = await prisma.chatRoomMember.updateMany({
      where: { roomId, userId, status: "PENDING" },
      data: { status },
    });
    if (count === 0) throw new NotFoundError("No pending request from that user");
    this.setStatus(204);
  }

  /**
   * Latest messages in a room, returned oldest first. Page backwards with `before`.
   * Requires access to the room. Always empty for a temporary room (nothing is stored).
   * @isInt roomId
   * @isInt before
   * @minimum before 1
   * @isInt limit
   * @minimum limit 1
   * @maximum limit 100
   */
  @Get("rooms/{roomId}/messages")
  @Response<ErrorResponse>(403, "Not a member of this room")
  @Response<ErrorResponse>(404, "Room not found")
  public async listMessages(
    @Request() req: AuthenticatedRequest,
    @Path() roomId: number,
    @Query() before?: number,
    @Query() limit = 50,
  ): Promise<ChatMessagePage> {
    const room = await requireChatAccess(roomId, req.user);
    if (room.temporary) return { items: [], hasMore: false };
    const rows = await prisma.chatMessage.findMany({
      where: { roomId, ...(before ? { id: { lt: before } } : {}) },
      orderBy: { id: "desc" },
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    return { items: rows.slice(0, limit).reverse().map(toMessage), hasMore };
  }

  /**
   * Sends a message. Requires access to the room.
   *
   * Normal rooms store it; members get it live from the database change feed.
   * Temporary rooms store nothing: the message, with the verified sender, is broadcast on the
   * receive-only topic "chat:room:<id>:messages" to whoever has the room open, then it's gone.
   * @isInt roomId
   */
  @Post("rooms/{roomId}/messages")
  @SuccessResponse(201, "Created")
  @Response<ErrorResponse>(403, "Not a member of this room")
  @Response<ErrorResponse>(404, "Room not found")
  @Response<ErrorResponse>(422, "Validation failed")
  public async sendMessage(
    @Request() req: AuthenticatedRequest,
    @Path() roomId: number,
    @Body() body: SendChatMessageRequest,
  ): Promise<ChatMessageDto> {
    const text = body.body.trim();
    if (!text) throw new HttpError(422, "Message is empty");
    const room = await requireChatAccess(roomId, req.user);
    if (room.temporary) {
      const message: ChatMessageDto = {
        id: temporaryMessageId(),
        roomId,
        userId: req.user.id,
        authorName: displayName(req.user),
        body: text,
        createdAt: new Date(),
      };
      await broadcastTemporaryMessage(message);
      this.setStatus(201);
      return message;
    }
    const message = await prisma.chatMessage.create({
      data: { roomId, userId: req.user.id, authorName: displayName(req.user), body: text },
    });
    this.setStatus(201);
    return toMessage(message);
  }

  /**
   * Deletes one of your own messages.
   * @isInt id
   */
  @Delete("messages/{id}")
  @SuccessResponse(204, "Deleted")
  @Response<ErrorResponse>(403, "Not your message")
  @Response<ErrorResponse>(404, "Message not found")
  public async deleteMessage(@Request() req: AuthenticatedRequest, @Path() id: number): Promise<void> {
    // Stored ids are 32-bit; anything bigger (e.g. a temporary room's message) was never stored.
    if (id > MAX_STORED_ID) throw new NotFoundError(`Message ${id} not found`);
    const message = await prisma.chatMessage.findUnique({ where: { id }, select: { userId: true } });
    if (!message) throw new NotFoundError(`Message ${id} not found`);
    if (message.userId !== req.user.id) throw new ForbiddenError("You can only delete your own messages");
    await prisma.chatMessage.delete({ where: { id } });
    this.setStatus(204);
  }
}
