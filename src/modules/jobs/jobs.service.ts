import {
    Injectable,
    NotFoundException,
    ForbiddenException,
    BadRequestException,
} from '@nestjs/common';
import slugify from 'slugify';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { PaginationQueryDto } from '../../common/dto';

@Injectable()
export class JobsService {
    constructor(
        private prisma: PrismaService,
        private redisService: RedisService,
    ) { }

    async create(ownerId: string, data: any) {
        const slug = await this.generateUniqueSlug(data.title);

        const job = await this.prisma.jobPost.create({
            data: {
                ownerId,
                title: data.title,
                slug,
                company: data.company,
                description: data.description,
                requirements: data.requirements,
                benefits: data.benefits,
                categoryId: data.categoryId,
                jobType: data.jobType,
                locationType: data.locationType,
                location: data.location,
                salaryMin: data.salaryMin,
                salaryMax: data.salaryMax,
                salaryCurrency: data.salaryCurrency,
                applicationUrl: data.applicationUrl,
                status: data.status || 'DRAFT',
                deadline: data.deadline,
                publishedAt: data.status === 'ACTIVE' ? new Date() : undefined,
            },
            include: { owner: { include: { profile: true } }, category: true },
        });

        await this.redisService.delPattern('jobs:list:*');
        return job;
    }

    async findAll(query: PaginationQueryDto & { jobType?: string; locationType?: string; categoryId?: string }) {
        const cacheKey = `jobs:list:${JSON.stringify(query)}`;
        const cached = await this.redisService.getJson(cacheKey);
        if (cached) return cached;

        const where: any = { deletedAt: null, status: 'ACTIVE' };
        if (query.search) {
            where.OR = [
                { title: { contains: query.search, mode: 'insensitive' } },
                { company: { contains: query.search, mode: 'insensitive' } },
                { description: { contains: query.search, mode: 'insensitive' } },
            ];
        }
        if (query.jobType) where.jobType = query.jobType;
        if (query.locationType) where.locationType = query.locationType;
        if (query.categoryId) where.categoryId = query.categoryId;

        const [items, total] = await Promise.all([
            this.prisma.jobPost.findMany({
                where,
                include: {
                    owner: { include: { profile: true } },
                    category: true,
                    _count: { select: { applications: true } },
                },
                orderBy: { [query.sort || 'createdAt']: query.order?.toLowerCase() || 'desc' },
                skip: query.skip,
                take: query.limit,
            }),
            this.prisma.jobPost.count({ where }),
        ]);

        const result = {
            data: items,
            meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / (query.limit || 12)) },
        };

        await this.redisService.setJson(cacheKey, result, 60);
        return result;
    }

    async findOne(id: string) {
        const job = await this.prisma.jobPost.findUnique({
            where: { id, deletedAt: null },
            include: {
                owner: { include: { profile: true } },
                category: true,
                _count: { select: { applications: true } },
            },
        });
        if (!job) throw new NotFoundException('Job not found');
        return job;
    }

    async update(id: string, userId: string, userRole: string, data: any) {
        const job = await this.prisma.jobPost.findUnique({ where: { id } });
        if (!job || job.deletedAt) throw new NotFoundException('Job not found');
        if (job.ownerId !== userId && userRole !== 'ADMIN') {
            throw new ForbiddenException('Insufficient permissions');
        }

        const updated = await this.prisma.jobPost.update({
            where: { id },
            data,
            include: { owner: { include: { profile: true } }, category: true },
        });

        await this.redisService.delPattern('jobs:*');
        return updated;
    }

    async remove(id: string, userId: string, userRole: string) {
        const job = await this.prisma.jobPost.findUnique({ where: { id } });
        if (!job || job.deletedAt) throw new NotFoundException('Job not found');
        if (job.ownerId !== userId && userRole !== 'ADMIN') throw new ForbiddenException('Insufficient permissions');

        await this.prisma.jobPost.update({ where: { id }, data: { deletedAt: new Date() } });
        await this.redisService.delPattern('jobs:*');
        return { message: 'Job deleted' };
    }

    async apply(jobId: string, applicantId: string, data: any) {
        const job = await this.prisma.jobPost.findUnique({ where: { id: jobId } });
        if (!job || job.deletedAt || job.status !== 'ACTIVE') {
            throw new NotFoundException('Job not found or not active');
        }
        if (job.ownerId === applicantId) {
            throw new BadRequestException('You cannot apply for your own job');
        }

        // Check duplicate application
        const existing = await this.prisma.jobApplication.findUnique({
            where: { jobId_applicantId: { jobId, applicantId } },
        });
        if (existing) throw new BadRequestException('You have already applied for this job');

        // Create conversation thread between owner and applicant
        const conversation = await this.prisma.conversation.create({
            data: {
                participants: {
                    createMany: {
                        data: [{ userId: job.ownerId }, { userId: applicantId }],
                    },
                },
            },
        });

        const application = await this.prisma.jobApplication.create({
            data: {
                jobId,
                applicantId,
                coverLetter: data.coverLetter,
                resumeKey: data.resumeKey,
                conversationId: conversation.id,
            },
            include: { applicant: { include: { profile: true } } },
        });

        return application;
    }

    async getApplications(jobId: string, userId: string, userRole: string, query: PaginationQueryDto) {
        const job = await this.prisma.jobPost.findUnique({ where: { id: jobId } });
        if (!job) throw new NotFoundException('Job not found');
        if (job.ownerId !== userId && userRole !== 'ADMIN') throw new ForbiddenException('Insufficient permissions');

        const [items, total] = await Promise.all([
            this.prisma.jobApplication.findMany({
                where: { jobId },
                include: { applicant: { include: { profile: true } } },
                orderBy: { createdAt: 'desc' },
                skip: query.skip,
                take: query.limit,
            }),
            this.prisma.jobApplication.count({ where: { jobId } }),
        ]);

        return {
            data: items,
            meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / (query.limit || 25)) },
        };
    }

    private async generateUniqueSlug(title: string): Promise<string> {
        let slug = slugify(title, { lower: true, strict: true });
        let existing = await this.prisma.jobPost.findUnique({ where: { slug } });
        let counter = 1;
        while (existing) {
            slug = `${slugify(title, { lower: true, strict: true })}-${counter}`;
            existing = await this.prisma.jobPost.findUnique({ where: { slug } });
            counter++;
        }
        return slug;
    }
}
