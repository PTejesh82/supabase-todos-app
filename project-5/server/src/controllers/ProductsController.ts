import { Controller, Get, Path, Response, Route, Security, Tags } from "@tsoa/runtime";
import { prisma } from "../db";
import { NotFoundError, type ErrorResponse } from "../errors";
import type { ProductDto } from "../models";

type ProductRow = { id: number; name: string; price: unknown; category: { name: string } };

const toDto = (p: ProductRow): ProductDto => ({
  id: p.id,
  name: p.name,
  price: Number(p.price),
  category: p.category.name,
});

@Route("products")
@Tags("Products")
@Security("supabase")
@Response<ErrorResponse>(401, "Not signed in")
export class ProductsController extends Controller {
  /** All products, sorted by name. */
  @Get()
  public async listProducts(): Promise<ProductDto[]> {
    const products = await prisma.product.findMany({ include: { category: true }, orderBy: { name: "asc" } });
    return products.map(toDto);
  }

  /** @isInt id */
  @Get("{id}")
  @Response<ErrorResponse>(404, "Product not found")
  public async getProduct(@Path() id: number): Promise<ProductDto> {
    const product = await prisma.product.findUnique({ where: { id }, include: { category: true } });
    if (!product) throw new NotFoundError(`Product ${id} not found`);
    return toDto(product);
  }
}
