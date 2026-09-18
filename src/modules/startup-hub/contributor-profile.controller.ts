import { Body, Controller, Get, Patch } from "@nestjs/common";
import {
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { ContributorProfileService } from "./contributor-profile.service";
import { Auth, CurrentUser } from "../../common/decorators";
import { UpsertContributorProfileDto } from "./dto/contributor-profile.dto";

@ApiTags("Startup Hub")
@Controller("startup-hub/contributor-profile")
@Auth()
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class ContributorProfileController {
  constructor(
    private readonly contributorProfileService: ContributorProfileService,
  ) {}

  @Get("me")
  @ApiOperation({
    summary: "Get your contributor profile",
    description:
      "Returns null if you haven't started building one yet. Includes completionPercent.",
  })
  @ApiOkResponse({ description: "Contributor profile returned" })
  async getMyProfile(@CurrentUser("sub") userId: string) {
    return this.contributorProfileService.getMyProfile(userId);
  }

  @Patch("me")
  @ApiOperation({
    summary: "Create or update your contributor profile",
    description:
      "Upserts scalar fields. projects/achievements/certifications, when included in the body, fully " +
      "replace the existing collection for that field — omit a field to leave it unchanged, or pass [] to clear it. " +
      "Defaults to DRAFT status — pass status: PUBLISHED to make it discoverable.",
  })
  @ApiBody({ type: UpsertContributorProfileDto })
  @ApiOkResponse({ description: "Contributor profile saved" })
  async upsert(
    @CurrentUser("sub") userId: string,
    @Body() dto: UpsertContributorProfileDto,
  ) {
    return this.contributorProfileService.upsert(userId, dto);
  }
}
