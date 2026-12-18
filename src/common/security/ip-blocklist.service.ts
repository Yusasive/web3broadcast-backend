import { ForbiddenException, Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";

const BLOCKLIST_CACHE_KEY = "security:blocked_ips:v1";
const BLOCKLIST_CACHE_TTL_S = 30;

interface CachedBlockEntry {
  ipAddress: string;
  scope: string;
  expiresAt: string | null;
}

@Injectable()
export class IpBlocklistService {
  private readonly logger = new Logger(IpBlocklistService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async assertIpNotBlocked(ipAddress: string | undefined): Promise<void> {
    if (!ipAddress || ipAddress === "unknown") return;
    const blocked = await this.isIpBlocked(ipAddress);
    if (blocked) {
      this.logger.warn(`Blocked login attempt from banned IP: ${ipAddress}`);
      throw new ForbiddenException(
        "Access from this IP address has been blocked by platform security.",
      );
    }
  }

  async isIpBlocked(rawIp: string): Promise<boolean> {
    const ip = this.normalizeIp(rawIp);
    if (!ip) return false;

    const entries = await this.getActiveEntries();
    const nowMs = Date.now();

    for (const entry of entries) {
      if (entry.expiresAt && new Date(entry.expiresAt).getTime() <= nowMs) {
        continue;
      }
      if (this.matchesEntry(ip, entry.ipAddress, entry.scope)) {
        return true;
      }
    }

    return false;
  }

  async invalidateCache(): Promise<void> {
    try {
      await this.redis.del(BLOCKLIST_CACHE_KEY);
    } catch (err) {
      this.logger.warn(
        `Failed to invalidate IP blocklist cache: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  matchesEntry(ip: string, ruleIp: string, scope: string): boolean {
    const normalizedRule = this.normalizeIp(ruleIp);
    if (scope === "SUBNET_24" || normalizedRule.endsWith("/24")) {
      const rulePrefix = this.ipv4Prefix24(normalizedRule.replace(/\/24$/, ""));
      const ipPrefix = this.ipv4Prefix24(ip);
      return Boolean(rulePrefix && ipPrefix && rulePrefix === ipPrefix);
    }
    return ip === normalizedRule;
  }

  private async getActiveEntries(): Promise<CachedBlockEntry[]> {
    try {
      const cached = await this.redis.get(BLOCKLIST_CACHE_KEY);
      if (cached) {
        return JSON.parse(cached) as CachedBlockEntry[];
      }
    } catch (err) {
      this.logger.warn(
        `IP blocklist cache read failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const now = new Date();
    const rows = await this.prisma.blockedIp.findMany({
      where: {
        unblockedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { ipAddress: true, scope: true, expiresAt: true },
      take: 1000,
    });

    const entries: CachedBlockEntry[] = rows.map((r) => ({
      ipAddress: r.ipAddress,
      scope: r.scope,
      expiresAt: r.expiresAt?.toISOString() ?? null,
    }));

    try {
      await this.redis.set(
        BLOCKLIST_CACHE_KEY,
        JSON.stringify(entries),
        BLOCKLIST_CACHE_TTL_S,
      );
    } catch (err) {
      this.logger.warn(
        `IP blocklist cache write failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return entries;
  }

  private normalizeIp(ip: string): string {
    const trimmed = ip.trim().toLowerCase();
    return trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
  }

  private ipv4Prefix24(ip: string): string | null {
    const parts = ip.split(".");
    if (parts.length !== 4) return null;
    return `${parts[0]}.${parts[1]}.${parts[2]}`;
  }
}
