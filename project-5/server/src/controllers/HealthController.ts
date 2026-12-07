import { Controller, Get, Route, Tags } from "@tsoa/runtime";
import { prisma } from "../db";
import type { HealthStatus } from "../models";

@Route("health")
@Tags("Health")
export class HealthController extends Controller {
  /** Liveness check that also pings the database. */
  @Get()
  public async getHealth(): Promise<HealthStatus> {
    let database: HealthStatus["database"] = "up";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = "down";
      this.setStatus(503);
    }
    return { status: "ok", database, time: new Date() };
  }
}
