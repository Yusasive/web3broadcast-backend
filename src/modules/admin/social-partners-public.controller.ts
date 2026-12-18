import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Public } from "../../common/decorators";
import { AdminSocialPartnersService } from "./admin-social-partners.service";
import { TrackPartnerEventDto } from "./dto/admin-social-partners.dto";

@ApiTags("Social & Partners")
@Controller("site-socials")
export class SocialPartnersPublicController {
  constructor(
    private readonly adminSocialPartnersService: AdminSocialPartnersService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary:
      "Get visible social links, ecosystem partners, and display settings",
    description:
      "Public endpoint returning visible social media links, active ecosystem partners, and display configuration for header/footer/homepage rendering.",
  })
  @ApiOkResponse({ description: "Social links and partners returned" })
  async getPublicSocials() {
    return this.adminSocialPartnersService.getPublicSocialsAndPartners();
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post("partners/:id/track")
  @ApiOperation({
    summary: "Track partner logo impression or click",
    description:
      "Increments impressions or clicks for an ecosystem partner logo.",
  })
  @ApiOkResponse({ description: "Partner event tracked" })
  async trackPartnerEvent(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: TrackPartnerEventDto,
  ) {
    return this.adminSocialPartnersService.trackPartnerEvent(id, dto.event);
  }
}
