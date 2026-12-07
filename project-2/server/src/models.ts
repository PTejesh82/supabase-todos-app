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
