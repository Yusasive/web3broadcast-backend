import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Public } from "../../common/decorators";
import { AdminBannersService } from "./admin-banners.service";
import { TrackBannerEventDto } from "./dto/admin-banners.dto";

@ApiTags("Banners")
@Controller("banners")
export class BannersPublicController {
  constructor(private readonly adminBannersService: AdminBannersService) {}

  @Public()
  @Get("active")
  @ApiOperation({
    summary: "Get currently active platform banners",
    description:
      "Returns live banners matching the optional placement and user role, ordered by priority and capped by maxSimultaneousBanners.",
  })
  @ApiQuery({ name: "placement", required: false })
  @ApiQuery({ name: "role", required: false })
  @ApiOkResponse({ description: "Active banners returned" })
  async getActiveBanners(
    @Query("placement") placement?: string,
    @Query("role") role?: string,
  ) {
    return this.adminBannersService.getPublicActiveBanners(placement, role);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(":id/track")
  @ApiOperation({
    summary: "Track banner impression, CTA click, or dismissal",
    description:
      "Increments impressions, clicks, or dismissals and updates 14-day daily stats for the banner.",
  })
  @ApiOkResponse({ description: "Banner event tracked" })
  async trackBannerEvent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: TrackBannerEventDto,
  ) {
    return this.adminBannersService.trackPublicEvent(id, dto.event);
  }
}
