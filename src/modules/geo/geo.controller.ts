import { Controller, Get, Req, Logger } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiOkResponse } from "@nestjs/swagger";
import { Request } from "express";
import { GeoService } from "./geo.service";
import { GeoDetectResponseDto } from "./dto";

@ApiTags("Geo")
@Controller("geo")
export class GeoController {
  private readonly logger = new Logger(GeoController.name);

  constructor(private readonly geoService: GeoService) {}

  @Get("detect")
  @ApiOperation({
    summary: "Detect country, state, and city from client IP",
    description:
      "Returns country code, country name, state/region, city, and suggested locale based on the client's IP address. Results are cached for 24 hours per IP.",
  })
  @ApiOkResponse({
    description: "Geolocation detected successfully",
    type: GeoDetectResponseDto,
  })
  async detect(@Req() req: Request): Promise<GeoDetectResponseDto> {
    const ip = this.extractClientIp(req);
    this.logger.debug(`Geo detect called from IP: ${ip}`);
    return this.geoService.detectFromIp(ip);
  }

  private extractClientIp(req: Request): string {
    // Try multiple sources for the real client IP when behind proxies

    // 1. X-Forwarded-For (most common for proxies/load balancers)
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string") {
      const ips = forwarded.split(",").map((ip) => ip.trim());
      if (ips[0]) return ips[0];
    }

    // 2. CF-Connecting-IP (Cloudflare)
    const cfConnectingIp = req.headers["cf-connecting-ip"];
    if (typeof cfConnectingIp === "string") {
      return cfConnectingIp.trim();
    }

    // 3. X-Real-IP (Nginx reverse proxy)
    const xRealIp = req.headers["x-real-ip"];
    if (typeof xRealIp === "string") {
      return xRealIp.trim();
    }

    // 4. req.ip (Express, but may return IPv6 or private IP)
    if (req.ip) {
      return req.ip;
    }

    // 5. req.connection.remoteAddress (fallback)
    if (req.socket?.remoteAddress) {
      return req.socket.remoteAddress;
    }

    return "127.0.0.1";
  }
}
