import {
    Controller, Get, Post, Patch, Delete,
    Body, Param, Query, UseGuards, HttpCode, HttpStatus, Res,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JobsService } from './jobs.service';
import { JwtAuthGuard, JwtPayload } from '../../common/guards';
import { RolesGuard } from '../../common/guards';
import { Roles, UserRole, Public, CurrentUser } from '../../common/decorators';
import { PaginationQueryDto } from '../../common/dto';
import { ExportsService, ExportFormat } from '../exports/exports.service';
import { ShareService } from '../exports/share.service';

@ApiTags('Jobs')
@Controller('jobs')
export class JobsController {
    constructor(
        private readonly jobsService: JobsService,
        private readonly exportsService: ExportsService,
        private readonly shareService: ShareService,
    ) { }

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

    @Get(':id/export')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('access-token')
    @ApiOperation({ summary: 'Export job applicants (PDF or XLSX)' })
    @ApiQuery({ name: 'format', enum: ['pdf', 'xlsx'], required: false })
    async exportApplicants(
        @Param('id') id: string,
        @CurrentUser() user: JwtPayload,
        @Query('format') format: ExportFormat = 'xlsx',
        @Res() res: Response,
    ) {
        const result = await this.exportsService.exportJobApplicants(id, user.sub, user.role, format);
        // Async queued: return 202 JSON
        if (typeof result === 'object' && !Buffer.isBuffer(result) && (result as any).status === 'queued') {
            return res.status(HttpStatus.ACCEPTED).json(result);
        }
        if (format === 'xlsx') {
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename="job-applicants-${id}.xlsx"`);
            return res.send(result);
        }
        // PDF HTML (in prod, Puppeteer renders this to bytes)
        res.setHeader('Content-Type', 'text/html');
        return res.send(result);
    }

    @Get(':id/share')
    @Public()
    @ApiOperation({ summary: 'Get share link and Open Graph meta for this job' })
    async getShareMeta(@Param('id') id: string) {
        const job = await this.jobsService.findOne(id);
        return this.shareService.forJob(job);
    }
}
