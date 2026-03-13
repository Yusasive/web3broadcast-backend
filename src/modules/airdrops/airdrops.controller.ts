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
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { AirdropsService } from "./airdrops.service";
import { JwtAuthGuard, JwtPayload, RolesGuard } from "../../common/guards";
import { Roles, UserRole, Public, CurrentUser } from "../../common/decorators";
import { PaginationQueryDto } from "../../common/dto";

@ApiTags("Airdrops")
@Controller("airdrops")
export class AirdropsController {
  constructor(private readonly airdropsService: AirdropsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Create airdrop/bounty/testnet listing" })
  async create(@CurrentUser("sub") userId: string, @Body() data: any) {
    return this.airdropsService.create(userId, data);
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: "List airdrops (filter by type, status, blockchain)",
  })
  async findAll(@Query() query: PaginationQueryDto) {
    return this.airdropsService.findAll(query);
  }

  @Get(":id")
  @Public()
  @ApiOperation({ summary: "Get airdrop details" })
  async findOne(@Param("id") id: string) {
    return this.airdropsService.findOne(id);
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Edit airdrop listing" })
  async update(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Body() data: any,
  ) {
    return this.airdropsService.update(id, user.sub, user.role, data);
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "Soft delete airdrop" })
  async remove(@Param("id") id: string, @CurrentUser() user: JwtPayload) {
    return this.airdropsService.remove(id, user.sub, user.role);
  }

  @Post(":id/participate")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.INDIVIDUAL, UserRole.PUBLISHER)
  @ApiBearerAuth("access-token")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Register participation" })
  async participate(
    @Param("id") id: string,
    @CurrentUser("sub") userId: string,
    @Body("walletAddress") walletAddress?: string,
  ) {
    return this.airdropsService.participate(id, userId, walletAddress);
  }

  @Get(":id/participants")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth("access-token")
  @ApiOperation({ summary: "List participants (Owner/Admin)" })
  async getParticipants(
    @Param("id") id: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationQueryDto,
  ) {
    return this.airdropsService.getParticipants(id, user.sub, user.role, query);
  }
}
