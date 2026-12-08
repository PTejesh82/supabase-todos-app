// DTOs returned by the API. tsoa reads these to build validation and the OpenAPI spec.

export type Region = "NORTH" | "SOUTH" | "EAST" | "WEST";
export type OrderStatus = "PENDING" | "COMPLETED" | "CANCELLED";

export interface DashboardSummary {
  /** Revenue from COMPLETED orders */
  totalRevenue: number;
  totalOrders: number;
  completedOrders: number;
  averageOrderValue: number;
  productCount: number;
}

export interface MonthlyRevenue {
  /** YYYY-MM */
  month: string;
  revenue: number;
  orders: number;
}

export interface CategorySales {
  category: string;
  revenue: number;
  unitsSold: number;
}

export interface RegionSales {
  region: Region;
  revenue: number;
  orders: number;
}

export interface TopProduct {
  productId: number;
  name: string;
  category: string;
  revenue: number;
  unitsSold: number;
}

export interface ProductDto {
  id: number;
  name: string;
  price: number;
  category: string;
}

export interface OrderDto {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  region: Region;
  status: OrderStatus;
  orderedAt: Date;
}

export interface Paged<T> {
  items: T[];
  total: number;
}

export interface CreateOrderRequest {
  /** @isInt @minimum 1 */
  productId: number;
  /** @isInt @minimum 1 @maximum 100 */
  quantity: number;
  region: Region;
  status?: OrderStatus;
}

export interface CurrentUser {
  id: string;
  email?: string;
  phone?: string;
  role: string;
  /** app_metadata.role, if one has been assigned (e.g. "admin") */
  appRole?: string;
}

export interface HealthStatus {
  status: "ok";
  database: "up" | "down";
  time: Date;
}

// ---------- Chat ----------

/**
 * What the signed-in user may do in a room:
 * - open: no approval needed (#general), anyone can chat
 * - owner: created the room, approves join requests
 * - member: approved by the owner
 * - pending: asked to join, waiting for the owner
 * - declined: the owner said no (may ask again)
 * - none: hasn't asked to join
 * Only open, owner and member can read or send messages.
 */
export type ChatRoomAccess = "open" | "owner" | "member" | "pending" | "declined" | "none";

export interface ChatRoomDto {
  id: number;
  name: string;
  createdAt: Date;
  requiresApproval: boolean;
  /** Messages aren't stored: they're delivered live and vanish on refresh or when leaving the room */
  temporary: boolean;
  access: ChatRoomAccess;
  /** Join requests waiting for a decision (only counted for the owner, else 0) */
  pendingRequests: number;
}

export interface ChatJoinRequestDto {
  userId: string;
  /** Requester's display name */
  name: string;
  requestedAt: Date;
}

export interface CreateChatRoomRequest {
  /**
   * Lowercase letters, digits and single dashes, e.g. "sales-team".
   * @minLength 2
   * @maxLength 32
   * @pattern ^[a-z0-9]+(-[a-z0-9]+)*$
   */
  name: string;
  /** Don't store messages: only people with the room open see them, and they vanish on refresh. Default false. */
  temporary?: boolean;
}

export interface ChatMessageDto {
  id: number;
  roomId: number;
  /** Supabase user id of the author */
  userId: string;
  authorName: string;
  body: string;
  createdAt: Date;
}

export interface ChatMessagePage {
  /** Oldest first */
  items: ChatMessageDto[];
  /** True if there are older messages (pass the first item's id as `before`) */
  hasMore: boolean;
}

export interface SendChatMessageRequest {
  /**
   * @minLength 1
   * @maxLength 2000
   */
  body: string;
}
