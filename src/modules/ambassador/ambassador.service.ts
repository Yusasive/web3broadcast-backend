import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PostStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PaginationQueryDto } from "../../common/dto";
import {
  generateUniqueSlug,
  paginate,
  assertOwner,
  requireActive,
  requireExists,
} from "../../common/utils";
import {
  AmbassadorQueryDto,
  CreateAmbassadorProgramDto,
  UpdateAmbassadorProgramDto,
} from "./dto/ambassador.dto";
import { SubscribersService } from "../subscribers/subscribers.service";

@Injectable()
export class AmbassadorService {
  constructor(
    private prisma: PrismaService,
    private redisService: RedisService,
    private subscribersService: SubscribersService,
    private notificationsService: NotificationsService,
  ) {}

  private readonly programInclude = {
    owner: { include: { profile: true } },
  } as const;

  private notifyOnPublish(entity: {
    title: string;
    description?: string | null;
    slug: string;
  }) {
    this.subscribersService
      .notifySubscribers(
        "ambassador",
        entity.title,
        (entity.description ?? "").slice(0, 200),
        `/ambassador/${entity.slug}`,
      )
      .catch(() => {});
  }

  async create(ownerId: string, data: CreateAmbassadorProgramDto) {
    if (data.formFields) this.validateFormSchema(data.formFields);

    const slug = await generateUniqueSlug(data.title, (s) =>
      this.prisma.ambassadorProgram.findUnique({ where: { slug: s } }),
    );

    const program = await this.prisma.ambassadorProgram.create({
      data: {
        ownerId,
        title: data.title,
        slug,
        description: data.description,
        requirements: data.requirements,
        category: data.category,
        rewards: data.rewards,
        rewardAmount: data.rewardAmount,
        rewardToken: data.rewardToken,
        coverImageKey: data.coverImageKey,
        formFields: data.formFields || [],
        startDate: data.startDate,
        endDate: data.endDate,
        maxParticipants: data.maxParticipants,
        openSpots: data.openSpots,
        applicationDeadline: data.applicationDeadline,
        perksAndBenefits: data.perksAndBenefits,
        requiredSkills: data.requiredSkills,
        regionTags: data.regionTags || [],
        requireApplicationLetter: data.requireApplicationLetter || false,
        status: (data.status as PostStatus) ?? PostStatus.DRAFT,
        publishedAt: data.status === PostStatus.PUBLISHED ? new Date() : null,
        scheduledAt: data.scheduledAt,
      },
      include: this.programInclude,
    });

    await this.redisService.delPattern("ambassador:*");
    if (data.status === ("PUBLISHED" as any)) this.notifyOnPublish(program);

    return program;
  }

  async findAll(query: AmbassadorQueryDto) {
    const cacheKey = `ambassador:list:${JSON.stringify(query)}`;
    const cached = await this.redisService.getJson(cacheKey);
    if (cached) return cached;

    const where: any = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : { status: "PUBLISHED" }),
    };
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.ambassadorProgram.findMany({
        where,
        include: {
          ...this.programInclude,
          _count: { select: { applications: true } },
        },
        orderBy: {
          [query.sort || "createdAt"]: query.order?.toLowerCase() || "desc",
        },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.ambassadorProgram.count({ where }),
    ]);

    const result = paginate(items, total, query);
    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const program = await this.prisma.ambassadorProgram.findUnique({
      where: { id, deletedAt: null },
      include: {
        ...this.programInclude,
        _count: { select: { applications: true } },
      },
    });
    if (!program) throw new NotFoundException("Ambassador program not found");
    return program;
  }

  async update(
    id: string,
    userId: string,
    userRole: string,
    data: UpdateAmbassadorProgramDto,
  ) {
    const program = requireActive(
      await this.prisma.ambassadorProgram.findUnique({ where: { id } }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);
    if (data.formFields) this.validateFormSchema(data.formFields);

    const updated = await this.prisma.ambassadorProgram.update({
      where: { id },
      data: {
        ...(data as any),
        publishedAt:
          data.status === PostStatus.PUBLISHED ? new Date() : undefined,
      },
      include: this.programInclude,
    });

    await this.redisService.delPattern("ambassador:*");

    if (
      program.status !== PostStatus.PUBLISHED &&
      data.status === PostStatus.PUBLISHED
    ) {
      this.notifyOnPublish(updated);
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const program = requireActive(
      await this.prisma.ambassadorProgram.findUnique({ where: { id } }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);

    await this.prisma.ambassadorProgram.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("ambassador:*");
    return { message: "Ambassador program deleted" };
  }

  async apply(programId: string, applicantId: string, formResponses: any) {
    const program = requireActive(
      await this.prisma.ambassadorProgram.findUnique({
        where: { id: programId },
      }),
      "Ambassador program",
    );

    const existing = await this.prisma.ambassadorApplication.findUnique({
      where: { programId_applicantId: { programId, applicantId } },
    });
    if (existing) throw new BadRequestException("You have already applied");

    if (program.formFields) {
      this.validateFormResponses(program.formFields as any[], formResponses);
    }

    const conversation = await this.prisma.conversation.create({
      data: {
        participants: {
          createMany: {
            data: [{ userId: program.ownerId }, { userId: applicantId }],
          },
        },
      },
    });

    const application = await this.prisma.ambassadorApplication.create({
      data: {
        programId,
        applicantId,
        formResponses,
        conversationId: conversation.id,
      },
      include: { applicant: { include: { profile: true } } },
    });

    this.notificationsService
      .notify(
        program.ownerId,
        "APPLICATION_SUBMITTED",
        "New ambassador application received",
        `Someone applied to "${program.title}"`,
        { programId, applicationId: application.id },
      )
      .catch(() => {});

    return application;
  }

  async getApplications(
    programId: string,
    userId: string,
    userRole: string,
    query: PaginationQueryDto & { status?: string },
  ) {
    const program = requireExists(
      await this.prisma.ambassadorProgram.findUnique({
        where: { id: programId },
      }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);

    const where: any = { programId };
    if (query.status) where.status = query.status;

    const [items, total] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where,
        include: { applicant: { include: { profile: true } } },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.ambassadorApplication.count({ where }),
    ]);

    return paginate(items, total, query);
  }

  async updateApplicationStatus(
    programId: string,
    appId: string,
    userId: string,
    userRole: string,
    status: string,
  ) {
    const program = requireExists(
      await this.prisma.ambassadorProgram.findUnique({
        where: { id: programId },
      }),
      "Ambassador program",
    );
    assertOwner(program.ownerId, userId, userRole);

    const validStatuses = ["pending", "shortlisted", "selected", "rejected"];
    if (!validStatuses.includes(status))
      throw new BadRequestException("Invalid status");

    const updated = await this.prisma.ambassadorApplication.update({
      where: { id: appId },
      data: { status },
      include: { applicant: { include: { profile: true } } },
    });

    if (status === "selected" || status === "rejected") {
      const type =
        status === "selected" ? "APPLICATION_APPROVED" : "APPLICATION_REJECTED";
      const title =
        status === "selected"
          ? `Your application to "${program.title}" was approved`
          : `Your application to "${program.title}" was not selected`;
      this.notificationsService
        .notify(updated.applicantId, type, title, undefined, {
          programId,
          applicationId: appId,
        })
        .catch(() => {});
    }

    return updated;
  }

  async getMyApplications(userId: string, query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where: { applicantId: userId },
        include: { program: { include: this.programInclude } },
        orderBy: { updatedAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.ambassadorApplication.count({
        where: { applicantId: userId },
      }),
    ]);

    const formatted = items.map((app) => ({
      id: app.id,
      status: app.withdrawnAt ? "withdrawn" : app.status,
      withdrawnAt: app.withdrawnAt,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
      program: {
        id: app.program.id,
        title: app.program.title,
        slug: app.program.slug,
        endDate: app.program.endDate,
        rewards: app.program.rewards,
      },
    }));

    return paginate(formatted, total, query);
  }

  async getMyApplicationDetail(applicationId: string, userId: string) {
    const application = await this.prisma.ambassadorApplication.findUnique({
      where: { id: applicationId },
      include: { program: { include: this.programInclude } },
    });

    if (!application || application.applicantId !== userId) {
      throw new NotFoundException("Application not found");
    }

    return {
      ...application,
      statusOverview: {
        currentStatus: application.withdrawnAt
          ? "withdrawn"
          : application.status,
        isWithdrawn: !!application.withdrawnAt,
        withdrawnAt: application.withdrawnAt,
        withdrawalReason: application.withdrawalReason,
      },
    };
  }

  async withdrawAmbassadorApplication(
    applicationId: string,
    userId: string,
    reason?: string,
  ) {
    const application = await this.prisma.ambassadorApplication.findUnique({
      where: { id: applicationId },
    });

    if (!application || application.applicantId !== userId) {
      throw new NotFoundException("Application not found");
    }
    if (application.withdrawnAt)
      throw new BadRequestException("Application already withdrawn");

    return this.prisma.ambassadorApplication.update({
      where: { id: applicationId },
      data: {
        withdrawnAt: new Date(),
        withdrawalReason: reason ?? null,
        status: "withdrawn",
      },
    });
  }

  private validateFormSchema(fields: any[]) {
    const validTypes = [
      "text",
      "textarea",
      "select",
      "multi-select",
      "radio",
      "checkbox",
      "file upload",
      "url",
      "email",
      "phone",
    ];
    for (const field of fields) {
      if (!field.label || !field.type) {
        throw new BadRequestException(
          "Each form field must have a label and type",
        );
      }
      if (!validTypes.includes(field.type)) {
        throw new BadRequestException(`Invalid field type: ${field.type}`);
      }
    }
  }

  private validateFormResponses(schema: any[], responses: any) {
    for (const field of schema) {
      if (field.required && !responses[field.id]) {
        throw new BadRequestException(`Field "${field.label}" is required`);
      }
    }
  }
}
