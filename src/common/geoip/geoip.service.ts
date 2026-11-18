import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CityResponse, Reader, open } from "maxmind";

export type GeoPlace = { country: string | null; city: string | null };

/**
 * Where a request came from. Uses a MaxMind GeoLite2 / GeoIP2 City database file (GEOIP_DB_PATH) when
 * one is configured, and otherwise the country and city headers a CDN such as Cloudflare adds.
 * Returns nothing for private addresses.
 */
@Injectable()
export class GeoIpService implements OnModuleInit {
  private readonly log = new Logger(GeoIpService.name);
  private reader: Reader<CityResponse> | null = null;

  constructor(private config: ConfigService) {}

  async onModuleInit() {
    const path = this.config.get<string>("GEOIP_DB_PATH");
    if (!path) return;
    try {
      this.reader = await open<CityResponse>(path);
      this.log.log("GeoIP database loaded");
    } catch (e) {
      this.log.warn(
        `GeoIP database could not be loaded: ${(e as Error).message}`,
      );
    }
  }

  private isPrivate(ip: string) {
    return (
      /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
        ip,
      ) ||
      ip === "::1" ||
      /^f[cd][0-9a-f]{2}:/i.test(ip) ||
      /^fe80:/i.test(ip)
    );
  }

  lookup(
    ip?: string | null,
    headers: Record<string, string | string[] | undefined> = {},
  ): GeoPlace {
    const h = (k: string) => {
      const v = headers[k];
      return (Array.isArray(v) ? v[0] : v)?.trim() || null;
    };
    const clean = ip?.replace(/^::ffff:/, "") ?? null;

    if (clean && !this.isPrivate(clean) && this.reader) {
      try {
        const r = this.reader.get(clean);
        if (r)
          return {
            country: r.country?.iso_code ?? null,
            city: r.city?.names?.en ?? null,
          };
      } catch {
        // fall through to headers
      }
    }
    // Set by the CDN in front of the server; "XX" and "T1" mean unknown / Tor.
    const country =
      h("cf-ipcountry") ??
      h("x-vercel-ip-country") ??
      h("cloudfront-viewer-country");
    const city =
      h("cf-ipcity") ?? h("x-vercel-ip-city") ?? h("cloudfront-viewer-city");
    return {
      country:
        country && !["XX", "T1"].includes(country.toUpperCase())
          ? country.toUpperCase().slice(0, 2)
          : null,
      city: city ? decodeURIComponent(city).slice(0, 80) : null,
    };
  }
}
