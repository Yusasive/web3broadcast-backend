import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import slugify from "slugify";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import { PaginationQueryDto } from "../../common/dto";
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
  ) {}

  async create(ownerId: string, data: CreateAmbassadorProgramDto) {
    const slug = await this.generateUniqueSlug(data.title);

    // Validate form field schema
    if (data.formFields) this.validateFormSchema(data.formFields);

    const program = await this.prisma.ambassadorProgram.create({
      data: {
        ownerId,
        title: data.title,
        slug,
        description: data.description,
        requirements: data.requirements,
        rewards: data.rewards,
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
        status: (data.status as any) || "DRAFT",
        publishedAt: data.status === ("PUBLISHED" as any) ? new Date() : null,
        scheduledAt: data.scheduledAt,
      },
      include: { owner: { include: { profile: true } } },
    });
    await this.redisService.delPattern("ambassador:*");

    if (data.status === ("PUBLISHED" as any)) {
      this.subscribersService
        .notifySubscribers(
          "ambassador",
          program.title,
          (program.description ?? "").slice(0, 200),
          `/ambassador/${program.slug}`,
        )
        .catch(() => {});
    }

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
          owner: { include: { profile: true } },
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

    const result = {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };
    await this.redisService.setJson(cacheKey, result, 60);
    return result;
  }

  async findOne(id: string) {
    const program = await this.prisma.ambassadorProgram.findUnique({
      where: { id, deletedAt: null },
      include: {
        owner: { include: { profile: true } },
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
    const program = await this.prisma.ambassadorProgram.findUnique({
      where: { id },
    });
    if (!program || program.deletedAt) throw new NotFoundException("Not found");
    if (program.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    if (data.formFields) this.validateFormSchema(data.formFields);
    const updated = await this.prisma.ambassadorProgram.update({
      where: { id },
      data: {
        ...(data as any),
        publishedAt:
          data.status === ("PUBLISHED" as any) ? new Date() : undefined,
      },
      include: { owner: { include: { profile: true } } },
    });
    await this.redisService.delPattern("ambassador:*");

    if (
      (program.status as string) !== "PUBLISHED" &&
      data.status === ("PUBLISHED" as any)
    ) {
      this.subscribersService
        .notifySubscribers(
          "ambassador",
          updated.title,
          (updated.description ?? "").slice(0, 200),
          `/ambassador/${updated.slug}`,
        )
        .catch(() => {});
    }

    return updated;
  }

  async remove(id: string, userId: string, userRole: string) {
    const program = await this.prisma.ambassadorProgram.findUnique({
      where: { id },
    });
    if (!program || program.deletedAt) throw new NotFoundException("Not found");
    if (program.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    await this.prisma.ambassadorProgram.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.redisService.delPattern("ambassador:*");
    return { message: "Ambassador program deleted" };
  }

  async apply(programId: string, applicantId: string, formResponses: any) {
    const program = await this.prisma.ambassadorProgram.findUnique({
      where: { id: programId },
    });
    if (!program || program.deletedAt) throw new NotFoundException("Not found");

    const existing = await this.prisma.ambassadorApplication.findUnique({
      where: { programId_applicantId: { programId, applicantId } },
    });
    if (existing) throw new BadRequestException("You have already applied");

    // Validate form responses against schema
    if (program.formFields)
      this.validateFormResponses(program.formFields as any[], formResponses);

    // Create conversation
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

    this.prisma.notification
      .create({
        data: {
          userId: program.ownerId,
          type: "NEW_AMBASSADOR_APPLICATION",
          title: "New ambassador application received",
          body: `Someone applied to "${program.title}"`,
          data: { programId, applicationId: application.id },
        },
      })
      .catch(() => {});

    return application;
  }

  async getApplications(
    programId: string,
    userId: string,
    userRole: string,
    query: PaginationQueryDto & { status?: string },
  ) {
    const program = await this.prisma.ambassadorProgram.findUnique({
      where: { id: programId },
    });
    if (!program) throw new NotFoundException("Not found");
    if (program.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");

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
    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 25)),
      },
    };
  }

  async updateApplicationStatus(
    programId: string,
    appId: string,
    userId: string,
    userRole: string,
    status: string,
  ) {
    const program = await this.prisma.ambassadorProgram.findUnique({
      where: { id: programId },
    });
    if (!program) throw new NotFoundException("Not found");
    if (program.ownerId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");

    const validStatuses = ["pending", "shortlisted", "selected", "rejected"];
    if (!validStatuses.includes(status))
      throw new BadRequestException("Invalid status");

    return this.prisma.ambassadorApplication.update({
      where: { id: appId },
      data: { status },
      include: { applicant: { include: { profile: true } } },
    });
  }

  // ─── Individual: my applications ────────────────────────────────────────────

  async getMyApplications(userId: string, query: PaginationQueryDto) {
    const [items, total] = await Promise.all([
      this.prisma.ambassadorApplication.findMany({
        where: { applicantId: userId },
        include: {
          program: {
            include: { owner: { include: { profile: true } } },
          },
        },
        orderBy: { updatedAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.ambassadorApplication.count({
        where: { applicantId: userId },
      }),
    ]);

    return {
      data: items.map((app) => ({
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
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };
  }

  async getMyApplicationDetail(applicationId: string, userId: string) {
    const application = await this.prisma.ambassadorApplication.findUnique({
      where: { id: applicationId },
      include: {
        program: {
          include: { owner: { include: { profile: true } } },
        },
      },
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
    if (application.withdrawnAt) {
      throw new BadRequestException("Application already withdrawn");
    }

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
      if (!field.label || !field.type)
        throw new BadRequestException(
          "Each form field must have a label and type",
        );
      if (!validTypes.includes(field.type))
        throw new BadRequestException(`Invalid field type: ${field.type}`);
    }
  }

  private validateFormResponses(schema: any[], responses: any) {
    for (const field of schema) {
      if (field.required && !responses[field.id]) {
        throw new BadRequestException(`Field "${field.label}" is required`);
      }
    }
  }

  private async generateUniqueSlug(title: string): Promise<string> {
    let slug = slugify(title, { lower: true, strict: true });
    let existing = await this.prisma.ambassadorProgram.findUnique({
      where: { slug },
    });
    let counter = 1;
    while (existing) {
      slug = `${slugify(title, { lower: true, strict: true })}-${counter}`;
      existing = await this.prisma.ambassadorProgram.findUnique({
        where: { slug },
      });
      counter++;
    }
    return slug;
  }
}
