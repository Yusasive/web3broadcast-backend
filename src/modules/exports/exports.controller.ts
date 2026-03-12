import {
    Controller, Get, Param, Query, Res, UseGuards, HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ExportsService, ExportFormat } from './exports.service';
import { JwtAuthGuard, JwtPayload } from '../../common/guards';
import { CurrentUser } from '../../common/decorators';

@ApiTags('Exports')
@Controller('exports')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('access-token')
export class ExportsController {
    constructor(private readonly exportsService: ExportsService) { }

    @Get(':jobId/status')
    @ApiOperation({ summary: 'Poll async export job status' })
    async getJobStatus(@Param('jobId') jobId: string) {
        return this.exportsService.getExportJobStatus(jobId);
    }
}
