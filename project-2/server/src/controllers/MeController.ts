import { Controller, Get, Request, Response, Route, Security, Tags } from "@tsoa/runtime";
import type { AuthenticatedRequest } from "../auth";
import type { ErrorResponse } from "../errors";
import type { CurrentUser } from "../models";

@Route("me")
@Tags("Auth")
@Security("supabase")
@Response<ErrorResponse>(401, "Not signed in")
export class MeController extends Controller {
  /** The signed-in user, as seen by the API (decoded from the verified token). */
  @Get()
  public async getMe(@Request() req: AuthenticatedRequest): Promise<CurrentUser> {
    const { id, email, phone, role, appMetadata } = req.user;
    return { id, email, phone, role, appRole: typeof appMetadata.role === "string" ? appMetadata.role : undefined };
  }
}
