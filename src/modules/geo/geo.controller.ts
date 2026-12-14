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

  /** `req.ip` already honours the `trust proxy` setting, so forwarded headers can't be spoofed past it. */
  private extractClientIp(req: Request): string {
    return req.ip || req.socket?.remoteAddress || "127.0.0.1";
  }
}
