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
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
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
  @ApiOperation({ summary: "Upload research paper" })
  async createPaper(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.researchService.createPaper(userId, data);
  }

  @Get("papers")
  @Public()
  @ApiOperation({ summary: "List published papers" })
  async findAllPapers(@Query() query: PaginationQueryDto) {
    return this.researchService.findAllPapers(query);
  }

  @Get("papers/:id")
  @Public()
  @ApiOperation({ summary: "Paper detail + download link" })
  async findOnePaper(@Param("id") id: string) {
    return this.researchService.findOnePaper(id);
  }

  @Patch("papers/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Edit paper metadata" })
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
  @ApiOperation({ summary: "Soft delete paper" })
  async removePaper(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.researchService.removePaper(id, user.sub, user.role);
  }

  @Get("researchers/:id")
  @Public()
  @ApiOperation({ summary: "Public researcher profile (respects visibility)" })
  async getProfile(@Param("id") id: string) {
    return this.researchService.getResearcherProfile(id);
  }

  @Patch("researchers/:id/profile")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Update profile data and visibility" })
  async updateProfile(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.researchService.updateResearcherProfile(userId, data);
  }
}
