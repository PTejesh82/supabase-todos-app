import {
  Body,
  Controller,
  Delete,
  Get,
  Path,
  Post,
  Query,
  Response,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from "@tsoa/runtime";
import { prisma } from "../db";
import { NotFoundError, type ErrorResponse } from "../errors";
import type { CreateOrderRequest, OrderDto, Paged } from "../models";

const orderInclude = { product: { select: { name: true } } } as const;

type OrderRow = {
  id: number;
  productId: number;
  quantity: number;
  unitPrice: unknown;
  total: unknown;
  region: OrderDto["region"];
  status: OrderDto["status"];
  orderedAt: Date;
  product: { name: string };
};

const toDto = (o: OrderRow): OrderDto => ({
  id: o.id,
  productId: o.productId,
  productName: o.product.name,
  quantity: o.quantity,
  unitPrice: Number(o.unitPrice),
  total: Number(o.total),
  region: o.region,
  status: o.status,
  orderedAt: o.orderedAt,
});

@Route("orders")
@Tags("Orders")
@Security("supabase")
@Response<ErrorResponse>(401, "Not signed in")
export class OrdersController extends Controller {
  /**
   * Most recent orders first.
   * @isInt limit
   * @minimum limit 1
   * @maximum limit 100
   * @isInt offset
   * @minimum offset 0
   */
  @Get()
  public async listOrders(@Query() limit = 10, @Query() offset = 0): Promise<Paged<OrderDto>> {
    const [items, total] = await Promise.all([
      prisma.order.findMany({ include: orderInclude, orderBy: { orderedAt: "desc" }, take: limit, skip: offset }),
      prisma.order.count(),
    ]);
    return { items: items.map(toDto), total };
  }

  /** Creates an order. Price is taken from the product, not the request. */
  @Post()
  @SuccessResponse(201, "Created")
  @Response<ErrorResponse>(404, "Product not found")
  @Response<ErrorResponse>(422, "Validation failed")
  public async createOrder(@Body() body: CreateOrderRequest): Promise<OrderDto> {
    const product = await prisma.product.findUnique({ where: { id: body.productId } });
    if (!product) throw new NotFoundError(`Product ${body.productId} not found`);

    const unitPrice = Number(product.price);
    const order = await prisma.order.create({
      data: {
        productId: product.id,
        quantity: body.quantity,
        unitPrice,
        total: Math.round(unitPrice * body.quantity * 100) / 100,
        region: body.region,
        status: body.status ?? "COMPLETED",
      },
      include: orderInclude,
    });
    this.setStatus(201);
    return toDto(order);
  }

  /** @isInt id */
  @Delete("{id}")
  @SuccessResponse(204, "Deleted")
  @Response<ErrorResponse>(404, "Order not found")
  public async deleteOrder(@Path() id: number): Promise<void> {
    const { count } = await prisma.order.deleteMany({ where: { id } });
    if (count === 0) throw new NotFoundError(`Order ${id} not found`);
    this.setStatus(204);
  }
}
