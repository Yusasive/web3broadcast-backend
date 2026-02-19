import {
    Controller, Get, Post, Patch, Delete,
    Body, Param, Query, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JobsService } from './jobs.service';
import { JwtAuthGuard, JwtPayload } from '../../common/guards';
import { RolesGuard } from '../../common/guards';
import { Roles, UserRole, Public, CurrentUser } from '../../common/decorators';
import { PaginationQueryDto } from '../../common/dto';

@ApiTags('Jobs')
@Controller('jobs')
export class JobsController {
    constructor(private readonly jobsService: JobsService) { }

    @Post()
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(UserRole.PROJECT_OWNER, UserRole.ADMIN)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Post a new job (Project Owner only)' })
    async create(@CurrentUser('sub') userId: string, @Body() data: any) {
        return this.jobsService.create(userId, data);
    }

    @Get()
    @Public()
    @ApiOperation({ summary: 'List jobs (filterable: type, location, category, keyword)' })
    async findAll(@Query() query: PaginationQueryDto) {
        return this.jobsService.findAll(query);
    }

    @Get(':id')
    @Public()
    @ApiOperation({ summary: 'Get job details' })
    async findOne(@Param('id') id: string) {
        return this.jobsService.findOne(id);
    }

    @Patch(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Edit job post' })
    async update(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() data: any) {
        return this.jobsService.update(id, user.sub, user.role, data);
    }

    @Delete(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Soft delete job' })
    async remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
        return this.jobsService.remove(id, user.sub, user.role);
    }

    @Post(':id/apply')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(UserRole.INDIVIDUAL, UserRole.PUBLISHER)
    @ApiBearerAuth('access-token')
    @HttpCode(HttpStatus.CREATED)
    @ApiOperation({ summary: 'Submit job application' })
    async apply(@Param('id') id: string, @CurrentUser('sub') userId: string, @Body() data: any) {
        return this.jobsService.apply(id, userId, data);
    }

    @Get(':id/applications')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'List applicants for a job (Owner/Admin only)' })
    async getApplications(
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
        @Query() query: PaginationQueryDto,
    ) {
        return this.jobsService.getApplications(id, user.sub, user.role, query);
    }
}
