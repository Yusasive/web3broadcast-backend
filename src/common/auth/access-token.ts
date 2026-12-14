import { JwtService } from "@nestjs/jwt";
import { RedisService } from "../../redis/redis.service";
import type { JwtPayload } from "../guards/jwt-auth.guard";

/**
 * Verifies an access token the same way everywhere (HTTP guard, WebSocket handshake, optional-auth endpoints):
 * valid signature and expiry, carries a jti, and that jti has not been revoked. Returns null when it fails.
 */
export async function verifyAccessToken(
  jwt: JwtService,
  redis: RedisService,
  secret: string,
  token: string | undefined | null,
): Promise<JwtPayload | null> {
  if (!token) return null;
  let payload: JwtPayload;
  try {
    payload = await jwt.verifyAsync<JwtPayload>(token, {
      secret,
      algorithms: ["HS256"],
    });
  } catch {
    return null;
  }
  // Every token we issue has a jti; one without it can't be revoked, so it isn't accepted.
  if (!payload?.sub || !payload.jti) return null;
  if (await redis.isTokenBlacklisted(payload.jti)) return null;
  return payload;
}
