// Typed client for the project-5 server API.
import { supabase } from "./supabase";

const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export type Region = "NORTH" | "SOUTH" | "EAST" | "WEST";
export type OrderStatus = "PENDING" | "COMPLETED" | "CANCELLED";

export interface DashboardSummary {
  totalRevenue: number;
  totalOrders: number;
  completedOrders: number;
  averageOrderValue: number;
  productCount: number;
}
export interface MonthlyRevenue { month: string; revenue: number; orders: number }
export interface CategorySales { category: string; revenue: number; unitsSold: number }
export interface RegionSales { region: Region; revenue: number; orders: number }
export interface TopProduct { productId: number; name: string; category: string; revenue: number; unitsSold: number }
export interface Product { id: number; name: string; price: number; category: string }
export interface Order {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  region: Region;
  status: OrderStatus;
  orderedAt: string;
}
export interface Paged<T> { items: T[]; total: number }
export interface CreateOrder { productId: number; quantity: number; region: Region; status?: OrderStatus }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // getSession() returns the current token, refreshing it first if it has expired.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const res = await fetch(`${BASE}/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (res.status === 401) {
    // Session is no longer valid on the server: drop it so the login page shows.
    await supabase.auth.signOut();
    throw new Error("Your session has expired. Please sign in again.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed (${res.status})`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  summary: () => request<DashboardSummary>("/dashboard/summary"),
  revenueByMonth: (months = 12) => request<MonthlyRevenue[]>(`/dashboard/revenue-by-month?months=${months}`),
  salesByCategory: () => request<CategorySales[]>("/dashboard/sales-by-category"),
  salesByRegion: () => request<RegionSales[]>("/dashboard/sales-by-region"),
  topProducts: (limit = 5) => request<TopProduct[]>(`/dashboard/top-products?limit=${limit}`),
  products: () => request<Product[]>("/products"),
  orders: (limit = 8, offset = 0) => request<Paged<Order>>(`/orders?limit=${limit}&offset=${offset}`),
  createOrder: (body: CreateOrder) => request<Order>("/orders", { method: "POST", body: JSON.stringify(body) }),
  deleteOrder: (id: number) => request<void>(`/orders/${id}`, { method: "DELETE" }),
};

export const currency = (n: number) =>
  n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export const monthLabel = (yyyyMm: string) => {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
};

// ---------- Chat ----------

/** open/owner/member can chat; pending/declined/none must ask to join and be approved. */
export type ChatRoomAccess = "open" | "owner" | "member" | "pending" | "declined" | "none";
export interface ChatRoom {
  id: number;
  name: string;
  createdAt: string;
  requiresApproval: boolean;
  /** Messages aren't stored: delivered live only, gone on refresh */
  temporary: boolean;
  access: ChatRoomAccess;
  /** Waiting join requests (owner only) */
  pendingRequests: number;
}
export interface ChatJoinRequest { userId: string; name: string; requestedAt: string }
export const canChatIn = (room: ChatRoom) => room.access === "open" || room.access === "owner" || room.access === "member";
export interface ChatMessage {
  id: number;
  roomId: number;
  userId: string;
  authorName: string;
  body: string;
  createdAt: string;
}
export interface ChatMessagePage { items: ChatMessage[]; hasMore: boolean }

export const chatApi = {
  rooms: () => request<ChatRoom[]>("/chat/rooms"),
  createRoom: (name: string, temporary = false) =>
    request<ChatRoom>("/chat/rooms", { method: "POST", body: JSON.stringify({ name, temporary }) }),
  /** Latest messages (oldest first). Pass `before` (a message id) to page backwards. */
  messages: (roomId: number, before?: number, limit = 50) =>
    request<ChatMessagePage>(`/chat/rooms/${roomId}/messages?limit=${limit}${before ? `&before=${before}` : ""}`),
  send: (roomId: number, body: string) =>
    request<ChatMessage>(`/chat/rooms/${roomId}/messages`, { method: "POST", body: JSON.stringify({ body }) }),
  deleteMessage: (id: number) => request<void>(`/chat/messages/${id}`, { method: "DELETE" }),
  /** Ask the owner to let you in. */
  join: (roomId: number) => request<ChatRoom>(`/chat/rooms/${roomId}/join`, { method: "POST" }),
  /** Owner only. */
  joinRequests: (roomId: number) => request<ChatJoinRequest[]>(`/chat/rooms/${roomId}/requests`),
  approve: (roomId: number, userId: string) =>
    request<void>(`/chat/rooms/${roomId}/requests/${userId}/approve`, { method: "POST" }),
  decline: (roomId: number, userId: string) =>
    request<void>(`/chat/rooms/${roomId}/requests/${userId}/decline`, { method: "POST" }),
};
