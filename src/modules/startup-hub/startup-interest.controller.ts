import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { StartupInterestService } from "./startup-interest.service";
import { Auth, CurrentUser } from "../../common/decorators";
import {
  ConnectionsQueryDto,
  ExpressInterestDto,
  OwnerOutreachDto,
  SendConnectionMessageDto,
} from "./dto/startup-interest.dto";

@ApiTags("Startup Hub")
@Controller("startup-hub")
@Auth()
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class StartupInterestController {
  constructor(
    private readonly startupInterestService: StartupInterestService,
  ) {}

  @Post("listings/:id/interest")
  @ApiOperation({
    summary: "Express interest in a startup listing (as a contributor)",
    description:
      "Creates a pending connection to the listing owner, optionally tied to a specific role, " +
      "and starts a conversation thread. Omit roleId for general collaboration interest.",
  })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiBody({ type: ExpressInterestDto })
  @ApiOkResponse({ description: "Interest sent" })
  @ApiBadRequestResponse({
    description: "Listing not published, own listing, or already pending",
  })
  async expressInterest(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: ExpressInterestDto,
  ) {
    return this.startupInterestService.expressInterest(id, userId, dto);
  }

  @Post("listings/:id/outreach")
  @ApiOperation({
    summary: "Reach out to a contributor about a listing (owner only)",
    description:
      "Creates a pending connection initiated by the owner, and starts a conversation thread.",
  })
  @ApiParam({ name: "id", description: "StartupListing UUID" })
  @ApiBody({ type: OwnerOutreachDto })
  @ApiOkResponse({ description: "Outreach sent" })
  @ApiForbiddenResponse({ description: "Not the listing owner" })
  async ownerOutreach(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: OwnerOutreachDto,
  ) {
    return this.startupInterestService.ownerOutreach(id, userId, dto);
  }

  @Get("connections")
  @ApiOperation({
    summary: "List your Startup Hub connections",
    description:
      "Every interest you've sent or received, across your listings and your contributor profile. " +
      "filter=pending/sent/connected (default all), search by counterpart/project name, " +
      "sortBy=newest/oldest/alphabetical (default newest). Response includes counts for each tab.",
  })
  @ApiOkResponse({ description: "Connections returned" })
  async getConnections(
    @CurrentUser("sub") userId: string,
    @Query() query: ConnectionsQueryDto,
  ) {
    return this.startupInterestService.getConnections(userId, query);
  }

  @Get("connections/:id")
  @ApiOperation({
    summary: "Get connection details and conversation messages thread",
  })
  @ApiParam({ name: "id", description: "StartupInterest UUID" })
  @ApiOkResponse({ description: "Connection and thread messages returned" })
  @ApiNotFoundResponse({ description: "Connection not found" })
  async getConnection(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
  ) {
    return this.startupInterestService.getConnection(id, userId);
  }

  @Post("connections/:id/messages")
  @ApiOperation({
    summary: "Send a reply or message in the connection conversation thread",
  })
  @ApiParam({ name: "id", description: "StartupInterest UUID" })
  @ApiBody({ type: SendConnectionMessageDto })
  @ApiOkResponse({ description: "Message sent" })
  @ApiNotFoundResponse({ description: "Connection not found" })
  async sendMessage(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body() dto: SendConnectionMessageDto,
  ) {
    return this.startupInterestService.sendMessage(id, userId, dto);
  }

  @Patch("connections/:id/accept")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Accept a pending connection",
    description: "Adds the contributor to the listing's team on acceptance.",
  })
  @ApiParam({ name: "id", description: "StartupInterest UUID" })
  @ApiOkResponse({ description: "Connection accepted" })
  @ApiNotFoundResponse({ description: "Connection not found" })
  async accept(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.startupInterestService.accept(id, userId);
  }

  @Patch("connections/:id/decline")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Decline a pending connection" })
  @ApiParam({ name: "id", description: "StartupInterest UUID" })
  @ApiOkResponse({ description: "Connection declined" })
  @ApiNotFoundResponse({ description: "Connection not found" })
  async decline(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.startupInterestService.decline(id, userId);
  }

  @Patch("connections/:id/withdraw")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Withdraw a connection request you sent" })
  @ApiParam({ name: "id", description: "StartupInterest UUID" })
  @ApiOkResponse({ description: "Request withdrawn" })
  @ApiNotFoundResponse({ description: "Connection not found" })
  async withdraw(@Param("id") id: string, @CurrentUser("sub") userId: string) {
    return this.startupInterestService.withdraw(id, userId);
  }
}
