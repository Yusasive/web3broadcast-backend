import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { RedisService } from "../../redis/redis.service";

export interface GeoResult {
  countryCode: string;
  countryName: string;
  state?: string;
  city?: string;
  suggestedLocale: string;
}

// ip-api.com country-to-locale mapping (top locales)
const COUNTRY_TO_LOCALE: Record<string, string> = {
  US: "en",
  GB: "en",
  AU: "en",
  CA: "en",
  NZ: "en",
  IE: "en",
  NG: "en", // Nigeria
  SA: "ar",
  AE: "ar",
  EG: "ar",
  JO: "ar",
  KW: "ar",
  QA: "ar",
  MA: "ar",
  DZ: "ar",
  TN: "ar",
  LB: "ar",
  IQ: "ar",
  SY: "ar",
  FR: "fr",
  BE: "fr",
  CH: "fr",
  LU: "fr",
  ES: "es",
  MX: "es",
  AR: "es",
  CO: "es",
  CL: "es",
  CN: "zh",
  TW: "zh",
  HK: "zh",
  SG: "zh",
};

@Injectable()
export class GeoService {
  private readonly provider: string;
  private readonly CACHE_TTL = 86400; // 24 hours
  private readonly logger = new Logger(GeoService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {
    this.provider = this.configService.get<string>("GEOIP_PROVIDER", "ip-api");
  }

  async detectFromIp(ip: string): Promise<GeoResult> {
    const safeIp = ip.replace(/[^\w.:]/g, "");
    this.logger.debug(`Detecting geolocation for IP: ${safeIp}`);

    // Don't geolocate loopback or private IPs
    if (this.isPrivateOrLocalIp(safeIp)) {
      this.logger.warn(
        `IP ${safeIp} is private/local, returning default location`,
      );
      return { countryCode: "US", countryName: "Local", suggestedLocale: "en" };
    }

    const cacheKey = `geo:${safeIp}`;
    const cached = await this.redisService.getJson<GeoResult>(cacheKey);
    if (cached) {
      this.logger.debug(`Cache hit for IP: ${safeIp}`);
      return cached;
    }

    try {
      const result = await this.fetchFromIpApi(safeIp);
      this.logger.debug(`Geo result for IP ${safeIp}:`, result);
      await this.redisService.setJson(cacheKey, result, this.CACHE_TTL);
      return result;
    } catch (error) {
      this.logger.error(`Failed to fetch geolocation for IP ${safeIp}:`, error);
      return {
        countryCode: "US",
        countryName: "Unknown",
        suggestedLocale: "en",
      };
    }
  }

  private isPrivateOrLocalIp(ip: string): boolean {
    if (!ip) return true;

    // IPv6 loopback
    if (ip === "::1") return true;

    // IPv4 loopback
    if (ip === "127.0.0.1") return true;

    // Private IPv4 ranges
    if (ip.startsWith("192.168.")) return true;
    if (ip.startsWith("10.")) return true;
    // RFC 1918: 172.16.0.0/12 (172.16.x.x – 172.31.x.x)
    if (ip.startsWith("172.")) {
      const second = parseInt(ip.split(".")[1], 10);
      if (second >= 16 && second <= 31) return true;
    }
    if (ip.startsWith("169.254.")) return true; // Link-local

    // IPv6 private ranges
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // ULA
    if (ip.startsWith("fe80")) return true; // Link-local

    return false;
  }

  private async fetchFromIpApi(ip: string): Promise<GeoResult> {
    const safeIp = encodeURIComponent(ip);
    const url = `https://ip-api.com/json/${safeIp}?fields=status,country,countryCode,regionName,city`;
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const data: any = await response.json();

    if (data.status !== "success") {
      this.logger.warn("ip-api.com returned non-success status");
      return {
        countryCode: "US",
        countryName: "Unknown",
        suggestedLocale: "en",
      };
    }

    const countryCode: string = data.countryCode || "US";
    const countryName: string = data.country || "Unknown";
    const state: string = data.regionName || "";
    const city: string = data.city || "";
    const suggestedLocale = COUNTRY_TO_LOCALE[countryCode] || "en";

    return {
      countryCode,
      countryName,
      state: state || undefined,
      city: city || undefined,
      suggestedLocale,
    };
  }
}
