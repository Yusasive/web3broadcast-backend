import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";

/** Longest an access token can live; its jti stays blacklisted at least this long. */
const ACCESS_TOKEN_MAX_TTL_S = 3600;

/** Revocation reason for a session ended because the account signed in somewhere else. */
export const SIGNED_IN_ELSEWHERE = "SIGNED_IN_ELSEWHERE";

/**
 * Signs a user out everywhere: deletes their refresh sessions and blacklists the access token of each,
 * so tokens already handed out stop working immediately instead of at expiry.
 */
export async function revokeAllSessions(
  prisma: PrismaService,
  redis: RedisService,
  userId: string,
): Promise<void> {
  const sessions = await prisma.session.findMany({
    where: { userId },
    select: { jti: true },
  });
  await prisma.session.deleteMany({ where: { userId } });
  await revokeSessionTokens(redis, sessions);
}

/** Blacklists the access token of each session (deleting the sessions is up to the caller). */
export async function revokeSessionTokens(
  redis: RedisService,
  sessions: { jti: string | null }[],
  reason?: string,
): Promise<void> {
  await Promise.all(
    sessions
      .filter((s) => s.jti)
      .map((s) => redis.blacklistToken(s.jti!, ACCESS_TOKEN_MAX_TTL_S, reason)),
  );
}
