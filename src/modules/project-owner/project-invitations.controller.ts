import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Auth, CurrentUser, Public } from "../../common/decorators";
import { ProjectOwnerLifecycleService } from "./project-owner-lifecycle.service";

/** Responses to team invitations and ownership transfers (available to any signed-in user). */
@ApiTags("Project Invitations")
@Controller("project-invitations")
export class ProjectInvitationsController {
  constructor(private readonly lifecycle: ProjectOwnerLifecycleService) {}

  @Get("mine")
  @Auth()
  @ApiOperation({ summary: "Invitations and transfers waiting for me" })
  mine(@CurrentUser("sub") userId: string) {
    return this.lifecycle.mine(userId);
  }

  @Get("team/:token")
  @Public()
  @ApiOperation({
    summary: "Preview a team invitation link",
    description:
      "Shows the project, role and inviter. No account needed; accepting requires the invited account.",
  })
  @ApiOkResponse({ description: "Invitation preview" })
  previewTeam(@Param("token") token: string) {
    return this.lifecycle.previewTeamInvite(token);
  }

  @Post("team/:token/accept")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Accept a team invitation",
    description:
      "Only the invited account (or the account with the invited email) can accept. Adds you to the project team.",
  })
  acceptTeam(
    @Param("token") token: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.lifecycle.acceptTeamInvite(token, userId);
  }

  @Post("team/:token/decline")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Decline a team invitation" })
  declineTeam(
    @Param("token") token: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.lifecycle.declineTeamInvite(token, userId);
  }

  @Get("transfers/:id")
  @Auth()
  @ApiOperation({ summary: "View an ownership transfer (sender or recipient)" })
  getTransfer(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.lifecycle.getTransfer(id, userId);
  }

  @Post("transfers/:id/accept")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Accept a project ownership transfer",
    description:
      "Moves the project (and your content, if the sender included it) to you. Requires an active project-owner account.",
  })
  acceptTransfer(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.lifecycle.acceptTransfer(id, userId);
  }

  @Post("transfers/:id/decline")
  @Auth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Decline a project ownership transfer" })
  declineTransfer(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.lifecycle.declineTransfer(id, userId);
  }
}
