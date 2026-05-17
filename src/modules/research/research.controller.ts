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
  HttpCode,
  HttpStatus,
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
  ApiQuery,
} from "@nestjs/swagger";
import { ResearchService } from "./research.service";
import { ResearcherDashboardService } from "./researcher-dashboard.service";
import { ResearcherLibraryService } from "./researcher-library.service";
import { ResearcherAcademicService } from "./researcher-academic.service";
import { ResearcherCareerService } from "./researcher-career.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";
import {
  CreateResearchPaperDto,
  UpdateResearchPaperDto,
  UploadPaperVersionDto,
  PaperLibraryQueryDto,
} from "./dto/researcher-library.dto";
import {
  CreateEducationDto,
  UpdateEducationDto,
  CreateAwardDto,
  UpdateAwardDto,
  CreateLinkedInstitutionDto,
  UpdateLinkedInstitutionDto,
  CreateGrantDto,
  UpdateGrantDto,
} from "./dto/academic-history.dto";
import {
  CreateCareerRoadmapDto,
  UpdateCareerRoadmapDto,
} from "./dto/career-roadmap.dto";

@ApiTags("Research")
@Controller("research")
export class ResearchController {
  constructor(
    private readonly researchService: ResearchService,
    private readonly dashboardService: ResearcherDashboardService,
    private readonly libraryService: ResearcherLibraryService,
    private readonly academicService: ResearcherAcademicService,
    private readonly careerService: ResearcherCareerService,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════════
  // RESEARCHER DASHBOARD
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("overview")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Researcher dashboard overview",
    description:
      "Returns KPIs (published papers, total downloads, activity views, auth score out of 100), " +
      "recent activity feed, and account completion status.",
  })
  @ApiOkResponse({
    description: "Dashboard overview returned",
    schema: {
      example: {
        kpis: {
          publishedPapers: 4,
          totalDownloads: 312,
          activityViews: 1450,
          authScore: 75,
        },
        recentActivity: [
          {
            id: "uuid",
            type: "PAPER_UPLOADED",
            title: "Quantum Entanglement in DeFi",
            subtitle: "Status: PUBLISHED",
            createdAt: "2026-05-10T09:00:00Z",
          },
        ],
        accountCompletion: {
          percentage: 62,
          items: [
            { label: "Profile Picture", completed: true },
            { label: "Biography", completed: false },
          ],
        },
      },
    },
  })
  async getDashboardOverview(@CurrentUser("sub") userId: string) {
    return this.dashboardService.getOverview(userId);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // RESEARCH LIBRARY (private — my papers)
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("library")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "My research library",
    description:
      "Returns the authenticated researcher's own papers. Filterable by academic status, " +
      "document type, and publication year. Includes the latest version number for each paper.",
  })
  @ApiQuery({
    name: "status",
    required: false,
    enum: ["DRAFT", "UNDER_REVIEW", "PUBLISHED", "ARCHIVED"],
  })
  @ApiQuery({
    name: "documentType",
    required: false,
    enum: ["PDF", "LATEX", "DOCX"],
  })
  @ApiQuery({ name: "year", required: false, type: String, example: "2024" })
  @ApiQuery({ name: "search", required: false, type: String })
  @ApiQuery({ name: "page", required: false, type: Number })
  @ApiQuery({ name: "limit", required: false, type: Number })
  @ApiOkResponse({ description: "Paginated list of own papers" })
  async getMyLibrary(
    @CurrentUser("sub") userId: string,
    @Query() query: PaperLibraryQueryDto,
  ) {
    return this.libraryService.getMyPapers(userId, query);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // PAPERS — PUBLIC
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("papers")
  @Public()
  @ApiOperation({
    summary: "List published papers (public)",
    description:
      "Returns publicly available published research papers. Supports keyword search.",
  })
  @ApiOkResponse({ description: "Paginated list of published papers" })
  async findAllPapers(@Query() query: PaginationQueryDto) {
    return this.researchService.findAllPapers(query);
  }

  @Get("papers/:id")
  @Public()
  @ApiOperation({
    summary: "Get published paper detail (public)",
    description:
      "Returns full metadata for a published public paper. Increments view count.",
  })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiOkResponse({ description: "Paper detail returned" })
  @ApiNotFoundResponse({ description: "Paper not found or not public" })
  async findOnePaper(@Param("id") id: string) {
    return this.researchService.findOnePaper(id);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // PAPERS — UPLOAD / MANAGE
  // ══════════════════════════════════════════════════════════════════════════════

  @Post("papers")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Upload research paper",
    description:
      "Creates a new paper with full metadata. Automatically creates version 1. " +
      "Upload the file to S3 first via POST /storage/presigned-upload (folder: papers), then pass the returned key here.",
  })
  @ApiCreatedResponse({ description: "Paper created and version 1 recorded" })
  @ApiBadRequestResponse({ description: "Validation error" })
  @ApiUnauthorizedResponse({ description: "Unauthorized" })
  @ApiForbiddenResponse({ description: "Researcher or Admin role required" })
  async createPaper(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateResearchPaperDto,
  ) {
    return this.libraryService.createPaper(userId, dto);
  }

  @Patch("papers/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update paper metadata",
    description:
      "Updates metadata only (title, abstract, status, privacy, etc.). Does NOT upload a new file — use POST /research/papers/:id/versions for that.",
  })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiOkResponse({ description: "Paper updated" })
  @ApiNotFoundResponse({ description: "Paper not found" })
  @ApiForbiddenResponse({ description: "Must be the paper author or Admin" })
  async updatePaper(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateResearchPaperDto,
  ) {
    return this.libraryService.updatePaper(id, user.sub, user.role, dto);
  }

  @Delete("papers/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Soft delete paper" })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiOkResponse({ description: "Paper soft-deleted" })
  @ApiForbiddenResponse({ description: "Insufficient permissions" })
  async removePaper(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.libraryService.deletePaper(id, user.sub, user.role);
  }

  // ─── Paper Versions ──────────────────────────────────────────────────────────

  @Post("papers/:id/versions")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Upload new paper version",
    description:
      "Uploads a new version of an existing paper. Each call increments the version counter. " +
      "Upload the new file to S3 first, then pass the returned key here. The paper's current paperKey is updated to the new version.",
  })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiCreatedResponse({ description: "New version recorded" })
  @ApiNotFoundResponse({ description: "Paper not found" })
  @ApiForbiddenResponse({ description: "Must be the paper author or Admin" })
  async uploadVersion(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UploadPaperVersionDto,
  ) {
    return this.libraryService.uploadVersion(id, user.sub, user.role, dto);
  }

  @Get("papers/:id/versions")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "List paper versions",
    description:
      "Returns all version history for a paper. Most recent version first.",
  })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiOkResponse({ description: "Version history returned" })
  @ApiForbiddenResponse({ description: "Must be the paper author or Admin" })
  async getVersions(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.libraryService.getVersions(id, user.sub, user.role);
  }

  @Post("papers/:id/download")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Record paper download and return S3 key",
    description:
      "Increments the download counter and returns the S3 key so the client can fetch a pre-signed download URL from GET /storage/presigned-download. Only works for PUBLISHED + PUBLIC papers.",
  })
  @ApiParam({ name: "id", description: "UUID of the research paper" })
  @ApiOkResponse({
    description: "Download recorded",
    schema: { example: { paperKey: "papers/uuid/paper.pdf" } },
  })
  @ApiNotFoundResponse({ description: "Paper not found" })
  @ApiForbiddenResponse({ description: "Paper is not publicly available" })
  async recordDownload(@Param("id") id: string) {
    return this.libraryService.recordDownload(id);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // RESEARCHER PUBLIC PROFILE
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("researchers/:id")
  @Public()
  @ApiOperation({
    summary: "Get researcher public profile",
    description:
      "Returns the public profile respecting the researcher's visibility settings. " +
      "Includes published papers, approved institution links, saved career entries, and academic history.",
  })
  @ApiParam({
    name: "id",
    description: "UUID of the researcher (user ID or profile ID)",
  })
  @ApiOkResponse({ description: "Researcher profile returned" })
  @ApiNotFoundResponse({ description: "Researcher not found" })
  async getProfile(@Param("id") id: string) {
    return this.researchService.getResearcherProfile(id);
  }

  @Patch("researchers/profile")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update own researcher profile",
    description:
      "Updates the authenticated researcher's profile (fullName, biography, affiliation, ORCID, socialLinks, visibility). " +
      "Upload profile picture to S3 first, then pass the key in profilePictureKey.",
  })
  @ApiOkResponse({ description: "Profile updated" })
  @ApiNotFoundResponse({ description: "Profile not found" })
  async updateProfile(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.researchService.updateResearcherProfile(userId, data);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // ACADEMIC HISTORY — EDUCATION
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("academic/education")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "List my education history" })
  @ApiOkResponse({ description: "Education history returned" })
  async getEducation(@CurrentUser("sub") userId: string) {
    return this.academicService.getEducation(userId);
  }

  @Post("academic/education")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Add education entry",
    description:
      "Adds a new education entry with institution, degree type, graduation year, and location.",
  })
  @ApiCreatedResponse({ description: "Education entry created" })
  async addEducation(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateEducationDto,
  ) {
    return this.academicService.addEducation(userId, dto);
  }

  @Patch("academic/education/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Update education entry" })
  @ApiParam({ name: "id", description: "UUID of the education entry" })
  @ApiOkResponse({ description: "Education entry updated" })
  @ApiNotFoundResponse({ description: "Entry not found" })
  async updateEducation(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
    @Body() dto: UpdateEducationDto,
  ) {
    return this.academicService.updateEducation(userId, id, dto);
  }

  @Delete("academic/education/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Delete education entry" })
  @ApiParam({ name: "id", description: "UUID of the education entry" })
  @ApiOkResponse({ description: "Education entry deleted" })
  @ApiNotFoundResponse({ description: "Entry not found" })
  async deleteEducation(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
  ) {
    return this.academicService.deleteEducation(userId, id);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // ACADEMIC HISTORY — AWARDS
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("academic/awards")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "List my awards" })
  @ApiOkResponse({ description: "Awards list returned" })
  async getAwards(@CurrentUser("sub") userId: string) {
    return this.academicService.getAwards(userId);
  }

  @Post("academic/awards")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Add award",
    description:
      "Registers an award with title, institution, year received, and optional official link.",
  })
  @ApiCreatedResponse({ description: "Award created" })
  async addAward(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateAwardDto,
  ) {
    return this.academicService.addAward(userId, dto);
  }

  @Patch("academic/awards/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Update award" })
  @ApiParam({ name: "id", description: "UUID of the award" })
  @ApiOkResponse({ description: "Award updated" })
  @ApiNotFoundResponse({ description: "Award not found" })
  async updateAward(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
    @Body() dto: UpdateAwardDto,
  ) {
    return this.academicService.updateAward(userId, id, dto);
  }

  @Delete("academic/awards/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Delete award" })
  @ApiParam({ name: "id", description: "UUID of the award" })
  @ApiOkResponse({ description: "Award deleted" })
  @ApiNotFoundResponse({ description: "Award not found" })
  async deleteAward(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
  ) {
    return this.academicService.deleteAward(userId, id);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // ACADEMIC HISTORY — LINKED INSTITUTIONS
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("academic/institutions")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "List my linked institutions",
    description:
      "Returns all institution affiliation requests with their current status (PENDING, APPROVED, REJECTED).",
  })
  @ApiOkResponse({ description: "Institution links returned" })
  async getLinkedInstitutions(@CurrentUser("sub") userId: string) {
    return this.academicService.getLinkedInstitutions(userId);
  }

  @Post("academic/institutions")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Request institution affiliation",
    description:
      "Sends an affiliation request to an institution. Status starts as PENDING until approved by an admin. " +
      "Setting isPrimary=true will unset the current primary affiliation.",
  })
  @ApiCreatedResponse({
    description: "Affiliation request submitted (status: PENDING)",
  })
  async linkInstitution(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateLinkedInstitutionDto,
  ) {
    return this.academicService.linkInstitution(userId, dto);
  }

  @Patch("academic/institutions/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update institution link",
    description:
      "Update organization name, role/title, or toggle as primary affiliation.",
  })
  @ApiParam({ name: "id", description: "UUID of the institution link" })
  @ApiOkResponse({ description: "Institution link updated" })
  @ApiNotFoundResponse({ description: "Institution link not found" })
  async updateLinkedInstitution(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
    @Body() dto: UpdateLinkedInstitutionDto,
  ) {
    return this.academicService.updateLinkedInstitution(userId, id, dto);
  }

  @Delete("academic/institutions/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Remove institution link" })
  @ApiParam({ name: "id", description: "UUID of the institution link" })
  @ApiOkResponse({ description: "Institution link removed" })
  @ApiNotFoundResponse({ description: "Institution link not found" })
  async removeLinkedInstitution(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
  ) {
    return this.academicService.removeLinkedInstitution(userId, id);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // ACADEMIC HISTORY — GRANTS (private — never publicly exposed)
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("academic/grants")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "List my research grants (private)",
    description:
      "Returns your registered grants. Grant data is kept private and never shown publicly.",
  })
  @ApiOkResponse({ description: "Grants list returned" })
  async getGrants(@CurrentUser("sub") userId: string) {
    return this.academicService.getGrants(userId);
  }

  @Post("academic/grants")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Register a research grant",
    description:
      "Registers a grant with project title, funding body, amount, currency, and verification link. " +
      "Grant information is kept secure and never exposed on public profiles.",
  })
  @ApiCreatedResponse({ description: "Grant registered" })
  async addGrant(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateGrantDto,
  ) {
    return this.academicService.addGrant(userId, dto);
  }

  @Patch("academic/grants/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Update grant" })
  @ApiParam({ name: "id", description: "UUID of the grant" })
  @ApiOkResponse({ description: "Grant updated" })
  @ApiNotFoundResponse({ description: "Grant not found" })
  async updateGrant(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
    @Body() dto: UpdateGrantDto,
  ) {
    return this.academicService.updateGrant(userId, id, dto);
  }

  @Delete("academic/grants/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Delete grant" })
  @ApiParam({ name: "id", description: "UUID of the grant" })
  @ApiOkResponse({ description: "Grant deleted" })
  @ApiNotFoundResponse({ description: "Grant not found" })
  async deleteGrant(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
  ) {
    return this.academicService.deleteGrant(userId, id);
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // PROFESSIONAL HISTORY — CAREER ROADMAP
  // ══════════════════════════════════════════════════════════════════════════════

  @Get("career")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "List my career roadmap",
    description:
      "Returns all career entries ordered by start date (most recent first). " +
      "SAVED entries are visible on the public profile; DRAFT entries are private.",
  })
  @ApiOkResponse({ description: "Career roadmap returned" })
  async getCareerRoadmap(@CurrentUser("sub") userId: string) {
    return this.careerService.getCareerRoadmap(userId);
  }

  @Post("career")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Add career entry",
    description:
      "Creates a new career roadmap entry with appointment type, position title, organization, dates, " +
      "research focus, link email, and optional badge image. Set status=SAVED to make it public.",
  })
  @ApiCreatedResponse({ description: "Career entry created" })
  async addCareerEntry(
    @CurrentUser("sub") userId: string,
    @Body() dto: CreateCareerRoadmapDto,
  ) {
    return this.careerService.addCareerEntry(userId, dto);
  }

  @Patch("career/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({
    summary: "Update career entry",
    description:
      "Update any field. Set status=SAVED to publish or status=DRAFT to hide. If isPresent=true, endDate is cleared automatically.",
  })
  @ApiParam({ name: "id", description: "UUID of the career entry" })
  @ApiOkResponse({ description: "Career entry updated" })
  @ApiNotFoundResponse({ description: "Career entry not found" })
  async updateCareerEntry(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
    @Body() dto: UpdateCareerRoadmapDto,
  ) {
    return this.careerService.updateCareerEntry(userId, id, dto);
  }

  @Delete("career/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESEARCHER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Delete career entry" })
  @ApiParam({ name: "id", description: "UUID of the career entry" })
  @ApiOkResponse({ description: "Career entry deleted" })
  @ApiNotFoundResponse({ description: "Career entry not found" })
  async deleteCareerEntry(
    @CurrentUser("sub") userId: string,
    @Param("id") id: string,
  ) {
    return this.careerService.deleteCareerEntry(userId, id);
  }
}
