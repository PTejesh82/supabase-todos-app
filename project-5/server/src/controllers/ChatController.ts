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
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { displayName, type AuthenticatedRequest } from "../auth";
import { ConflictError, ForbiddenError, HttpError, NotFoundError, type ErrorResponse } from "../errors";
import type {
  ChatMessageDto,
  ChatMessagePage,
  ChatRoomDto,
  CreateChatRoomRequest,
  SendChatMessageRequest,
} from "../models";

const toRoom = (r: { id: number; name: string; createdAt: Date }): ChatRoomDto => ({
  id: r.id,
  name: r.name,
  createdAt: r.createdAt,
});

const toMessage = (m: ChatMessageDto): ChatMessageDto => ({
  id: m.id,
  roomId: m.roomId,
  userId: m.userId,
  authorName: m.authorName,
  body: m.body,
  createdAt: m.createdAt,
});

async function requireRoom(roomId: number) {
  const room = await prisma.chatRoom.findUnique({ where: { id: roomId }, select: { id: true } });
  if (!room) throw new NotFoundError(`Room ${roomId} not found`);
}

/**
 * Chat rooms and messages. Every write goes through here (validated, attributed to the verified
 * user); clients receive new and deleted messages live from Supabase Realtime.
 */
@Route("chat")
@Tags("Chat")
@Security("supabase")
@Response<ErrorResponse>(401, "Not signed in")
export class ChatController extends Controller {
  /** All rooms, oldest first. */
  @Get("rooms")
  public async listRooms(): Promise<ChatRoomDto[]> {
    const rooms = await prisma.chatRoom.findMany({ orderBy: { id: "asc" } });
    return rooms.map(toRoom);
  }

  @Post("rooms")
  @SuccessResponse(201, "Created")
  @Response<ErrorResponse>(409, "A room with that name exists")
  @Response<ErrorResponse>(422, "Validation failed")
  public async createRoom(
    @Request() req: AuthenticatedRequest,
    @Body() body: CreateChatRoomRequest,
  ): Promise<ChatRoomDto> {
    try {
      const room = await prisma.chatRoom.create({ data: { name: body.name, createdBy: req.user.id } });
      this.setStatus(201);
      return toRoom(room);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw new ConflictError(`Room "${body.name}" already exists`);
      }
      throw e;
    }
  }

  /**
   * Latest messages in a room, returned oldest first. Page backwards with `before`.
   * @isInt roomId
   * @isInt before
   * @minimum before 1
   * @isInt limit
   * @minimum limit 1
   * @maximum limit 100
   */
  @Get("rooms/{roomId}/messages")
  @Response<ErrorResponse>(404, "Room not found")
  public async listMessages(
    @Path() roomId: number,
    @Query() before?: number,
    @Query() limit = 50,
  ): Promise<ChatMessagePage> {
    await requireRoom(roomId);
    const rows = await prisma.chatMessage.findMany({
      where: { roomId, ...(before ? { id: { lt: before } } : {}) },
      orderBy: { id: "desc" },
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    return { items: rows.slice(0, limit).reverse().map(toMessage), hasMore };
  }

  /** @isInt roomId */
  @Post("rooms/{roomId}/messages")
  @SuccessResponse(201, "Created")
  @Response<ErrorResponse>(404, "Room not found")
  @Response<ErrorResponse>(422, "Validation failed")
  public async sendMessage(
    @Request() req: AuthenticatedRequest,
    @Path() roomId: number,
    @Body() body: SendChatMessageRequest,
  ): Promise<ChatMessageDto> {
    const text = body.body.trim();
    if (!text) throw new HttpError(422, "Message is empty");
    await requireRoom(roomId);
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
    const message = await prisma.chatMessage.findUnique({ where: { id }, select: { userId: true } });
    if (!message) throw new NotFoundError(`Message ${id} not found`);
    if (message.userId !== req.user.id) throw new ForbiddenError("You can only delete your own messages");
    await prisma.chatMessage.delete({ where: { id } });
    this.setStatus(204);
  }
}
