import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EXPORT_QUEUE } from '../../common/queue/queue.constants';
import { ExportJobData, ExportsService } from './exports.service';

@Processor(EXPORT_QUEUE)
export class ExportsProcessor extends WorkerHost {
    private readonly logger = new Logger(ExportsProcessor.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly exportsService: ExportsService,
    ) { super(); }

    async process(job: Job<ExportJobData>): Promise<any> {
        const { type, entityId } = job.data;
        this.logger.log(`Processing async export: type=${type} entityId=${entityId}`);

        try {
            await job.updateProgress(10);

            let buffer: Buffer;
            let filename: string;

            switch (type) {
                case 'job_applicants': {
                    const jobPost = await this.prisma.jobPost.findUnique({ where: { id: entityId } });
                    const applications = await this.prisma.jobApplication.findMany({
                        where: { jobId: entityId },
                        include: { applicant: { include: { profile: true } } },
                        orderBy: { createdAt: 'desc' },
                    });
                    await job.updateProgress(50);
                    buffer = await this.exportsService.buildJobApplicantsXlsx(jobPost?.title || 'Export', applications);
                    filename = `job-applicants-${entityId}.xlsx`;
                    break;
                }
                case 'ambassador_applicants': {
                    const program = await this.prisma.ambassadorProgram.findUnique({ where: { id: entityId } });
                    const applications = await this.prisma.ambassadorApplication.findMany({
                        where: { programId: entityId },
                        include: { applicant: { include: { profile: true } } },
                        orderBy: { createdAt: 'desc' },
                    });
                    await job.updateProgress(50);
                    buffer = await this.exportsService.buildAmbassadorApplicantsXlsx(program?.title || 'Export', applications);
                    filename = `ambassador-applicants-${entityId}.xlsx`;
                    break;
                }
                case 'admin_users': {
                    const users = await this.prisma.user.findMany({
                        where: { deletedAt: null },
                        include: { profile: true },
                        orderBy: { createdAt: 'desc' },
                    });
                    await job.updateProgress(50);
                    buffer = await this.exportsService.buildUsersXlsx(users);
                    filename = `users-export-${Date.now()}.xlsx`;
                    break;
                }
                default:
                    throw new Error(`Unknown export type: ${type}`);
            }

            await job.updateProgress(100);
            this.logger.log(`Export complete: ${filename} (${buffer.length} bytes)`);

            // Return metadata — in production, upload buffer to S3/R2 here and return download URL
            return { filename, size: buffer.length, completedAt: new Date().toISOString() };
        } catch (error) {
            this.logger.error(`Export failed for job ${job.id}: ${error.message}`);
            throw error;
        }
    }
}
