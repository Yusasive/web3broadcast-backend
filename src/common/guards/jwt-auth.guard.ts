import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  HttpException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { ConfigService } from "@nestjs/config";
import { RedisService } from "../../redis/redis.service";
import { WorkspaceAccessService } from "../workspace/workspace-access.service";
import { verifyAccessToken } from "../auth/access-token";
import { SIGNED_IN_ELSEWHERE } from "../auth/session-revocation";

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  jti: string;
  iat: number;
  exp: number;
  /** Set when a team member is acting in the owner's workspace: who is really signed in. */
  actorId?: string;
  workspaceRole?: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly jwtSecret: string;

  constructor(
    private reflector: Reflector,
    private configService: ConfigService,
    private redisService: RedisService,
    private jwtService: JwtService,
    private workspace: WorkspaceAccessService,
  ) {
    const secret = this.configService.get<string>("JWT_ACCESS_SECRET");
    if (!secret) throw new Error("JWT_ACCESS_SECRET is not configured");
    this.jwtSecret = secret;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException("Access token is required");
    }

    const payload = await verifyAccessToken(
      this.jwtService,
      this.redisService,
      this.jwtSecret,
      token,
    );
    if (!payload) {
      throw await this.rejection(token);
    }

    try {
      request.user = payload;

      // A team member working inside the project owner's workspace acts with the owner's identity.
      const wsOwner = request.headers["x-workspace-owner"];
      if (typeof wsOwner === "string" && wsOwner && wsOwner !== payload.sub) {
        const ctx = await this.workspace.resolve(
          payload.sub,
          wsOwner,
          request.method,
          // The matched route pattern selects the handler, so authorize on it rather than the raw URL.
          request.route?.path ?? request.originalUrl ?? request.url ?? "",
          this.configService.get<string>("API_PREFIX", "api/v1"),
        );
        if (ctx) {
          request.user = {
            ...payload,
            sub: ctx.ownerId,
            email: ctx.ownerEmail,
            role: ctx.ownerRole,
            actorId: payload.sub,
            workspaceRole: ctx.role,
          } satisfies JwtPayload;
          this.workspace.audit(
            payload.sub,
            ctx.ownerId,
            request.method,
            request.originalUrl ?? "",
          );
        }
      }
      return true;
    } catch (error) {
      // Keep specific errors (e.g. a workspace permission problem) instead of masking them as a bad token.
      if (error instanceof HttpException) throw error;
      throw new UnauthorizedException("Invalid or expired access token");
    }
  }

  /**
   * The 401 for a token we won't accept. When it was ended by a sign-in on another device, say so with a
   * stable code (SESSION_REPLACED) so the app can explain it instead of showing a generic error.
   */
  private async rejection(token: string): Promise<UnauthorizedException> {
    const signed = await this.jwtService
      .verifyAsync<JwtPayload>(token, {
        secret: this.jwtSecret,
        algorithms: ["HS256"],
      })
      .catch(() => null);
    if (
      signed?.jti &&
      (await this.redisService.getRevocationReason(signed.jti)) ===
        SIGNED_IN_ELSEWHERE
    ) {
      return new UnauthorizedException({
        errorCode: "SESSION_REPLACED",
        message:
          "You were signed out because your account was signed in on another device.",
      });
    }
    return new UnauthorizedException("Invalid or expired access token");
  }

  private extractTokenFromHeader(request: any): string | undefined {
    const [type, token] = request.headers.authorization?.split(" ") ?? [];
    return type === "Bearer" ? token : undefined;
  }
}
