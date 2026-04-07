import { Controller, Get, Patch, Body, UseGuards } from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
} from "@nestjs/swagger";
import { UsersService } from "./users.service";
import { JwtAuthGuard, JwtPayload } from "../../common/guards";
import { CurrentUser } from "../../common/decorators";
import { UpdateProfileDto } from "./dto/update-profile.dto";

@ApiTags("Users")
@Controller("users")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get("me")
  @ApiOperation({
    summary: "Get current user profile",
    description:
      "Returns the full profile of the authenticated user, including role, preferences, and account status.",
  })
  @ApiOkResponse({ description: "User profile returned successfully" })
  async getProfile(@CurrentUser() user: JwtPayload) {
    return this.usersService.getProfile(user.sub);
  }

  @Patch("me")
  @ApiOperation({
    summary: "Update current user profile",
    description:
      "Updates editable profile fields (display name, avatar, bio, locale, etc.) for the authenticated user.",
  })
  @ApiOkResponse({ description: "Profile updated successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  async updateProfile(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(user.sub, dto);
  }
}
