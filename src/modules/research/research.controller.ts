import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiParam,
} from "@nestjs/swagger";
import { ResearchService } from "./research.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Research")
@Controller("research")
export class ResearchController {
  constructor(private readonly researchService: ResearchService) {}

  @Post("papers")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Upload research paper",
    description:
      "Creates a new research paper entry with metadata and a file reference. Only Researchers and Admins can submit papers.",
  })
  @ApiCreatedResponse({ description: "Research paper created successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  @ApiForbiddenResponse({
    description: "Forbidden — Researcher or Admin role required",
  })
  async createPaper(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.researchService.createPaper(userId, data);
  }

  @Get("papers")
  @Public()
  @ApiOperation({
    summary: "List published research papers",
    description:
      "Returns a paginated list of published research papers. Supports filtering by keyword, author, and topic.",
  })
  @ApiOkResponse({ description: "Paginated list of research papers" })
  async findAllPapers(@Query() query: PaginationQueryDto) {
    return this.researchService.findAllPapers(query);
  }

  @Get("papers/:id")
  @Public()
  @ApiOperation({
    summary: "Get research paper detail",
    description:
      "Returns the full metadata for a research paper including abstract, authors, and a signed download link.",
  })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiOkResponse({ description: "Research paper detail returned" })
  @ApiNotFoundResponse({ description: "Research paper not found" })
  async findOnePaper(@Param("id") id: string) {
    return this.researchService.findOnePaper(id);
  }

  @Patch("papers/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update research paper metadata",
    description:
      "Updates the metadata (title, abstract, tags, etc.) of an existing research paper. The requesting user must be the paper author or an Admin.",
  })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiOkResponse({ description: "Research paper updated successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiNotFoundResponse({ description: "Research paper not found" })
  @ApiForbiddenResponse({ description: "You can only edit your own papers" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async updatePaper(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: any,
  ) {
    return this.researchService.updatePaper(id, user.sub, user.role, data);
  }

  @Delete("papers/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Soft delete research paper",
    description:
      "Marks a research paper as deleted. The requesting user must be the paper author or an Admin. Data is not permanently removed.",
  })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiOkResponse({ description: "Research paper deleted successfully" })
  @ApiNotFoundResponse({ description: "Research paper not found" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async removePaper(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.researchService.removePaper(id, user.sub, user.role);
  }

  @Get("researchers/:id")
  @Public()
  @ApiOperation({
    summary: "Get researcher public profile",
    description:
      "Returns the public profile of a researcher. Respects the researcher's visibility settings — hidden fields are omitted.",
  })
  @ApiParam({ name: "id", description: "UUID of the researcher (user)" })
  @ApiOkResponse({ description: "Researcher profile returned" })
  @ApiNotFoundResponse({ description: "Researcher not found" })
  async getProfile(@Param("id") id: string) {
    return this.researchService.getResearcherProfile(id);
  }

  @Patch("researchers/:id/profile")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update researcher profile",
    description:
      "Updates the authenticated researcher's profile data and visibility settings (e.g. show/hide email, institution, bio).",
  })
  @ApiParam({ name: "id", description: "UUID of the researcher (user)" })
  @ApiOkResponse({ description: "Researcher profile updated successfully" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiUnauthorizedResponse({
    description: "Unauthorized — access token required",
  })
  async updateProfile(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.researchService.updateResearcherProfile(userId, data);
  }
}
