import { Controller, Get, Query, Response, Route, Security, Tags } from "@tsoa/runtime";
import * as dashboard from "../services/dashboardService";
import type { ErrorResponse } from "../errors";
import type { CategorySales, DashboardSummary, MonthlyRevenue, RegionSales, TopProduct } from "../models";

@Route("dashboard")
@Tags("Dashboard")
@Security("supabase")
@Response<ErrorResponse>(401, "Not signed in")
export class DashboardController extends Controller {
  /** KPI totals for the dashboard header cards. */
  @Get("summary")
  public async getSummary(): Promise<DashboardSummary> {
    return dashboard.getSummary();
  }

  /**
   * Completed-order revenue per month, oldest first, with empty months filled with 0.
   * @param months How many months back, including the current one
   * @isInt months
   * @minimum months 1
   * @maximum months 36
   */
  @Get("revenue-by-month")
  public async getRevenueByMonth(@Query() months = 12): Promise<MonthlyRevenue[]> {
    return dashboard.getRevenueByMonth(months);
  }

  /** Completed-order revenue and units per product category. */
  @Get("sales-by-category")
  public async getSalesByCategory(): Promise<CategorySales[]> {
    return dashboard.getSalesByCategory();
  }

  /** Completed-order revenue and order count per region. */
  @Get("sales-by-region")
  public async getSalesByRegion(): Promise<RegionSales[]> {
    return dashboard.getSalesByRegion();
  }

  /**
   * Best-selling products by revenue.
   * @isInt limit
   * @minimum limit 1
   * @maximum limit 50
   */
  @Get("top-products")
  public async getTopProducts(@Query() limit = 5): Promise<TopProduct[]> {
    return dashboard.getTopProducts(limit);
  }
}
