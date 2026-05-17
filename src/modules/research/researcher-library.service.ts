import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import {
  CreateResearchPaperDto,
  UpdateResearchPaperDto,
  UploadPaperVersionDto,
  PaperLibraryQueryDto,
} from "./dto/researcher-library.dto";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value: string, label = "ID"): string {
  if (!UUID_RE.test(value)) throw new BadRequestException(`Invalid ${label}`);
  return value;
}

function s(value: string | undefined | null): string | undefined {
  if (value == null) return undefined;
  return value.replace(/[\r\n]/g, " ").trim();
}

@Injectable()
export class ResearcherLibraryService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyPapers(userId: string, query: PaperLibraryQueryDto) {
    const profile = await this.requireProfile(userId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 12;
    const skip = (page - 1) * limit;

    const where: any = { researcherId: profile.id, deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.documentType) where.documentType = query.documentType;
    if (query.year) {
      const year = parseInt(query.year, 10);
      where.publicationDate = {
        gte: new Date(`${year}-01-01`),
        lt: new Date(`${year + 1}-01-01`),
      };
    }
    if (query.search) {
      const safeSearch = s(query.search);
      where.OR = [
        { title: { contains: safeSearch, mode: "insensitive" } },
        { abstract: { contains: safeSearch, mode: "insensitive" } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.researchPaper.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          versions: {
            orderBy: { versionNumber: "desc" },
            take: 1,
            select: { versionNumber: true, createdAt: true },
          },
        },
      }),
      this.prisma.researchPaper.count({ where }),
    ]);

    return {
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async createPaper(userId: string, dto: CreateResearchPaperDto) {
    const profile = await this.requireProfile(userId);
    const safeUserId = assertUuid(userId, "userId");

    const paper = await this.prisma.researchPaper.create({
      data: {
        researcherId: profile.id,
        authorId: safeUserId,
        title: s(dto.title)!,
        abstract: s(dto.abstract),
        keywords: dto.keywords ?? [],
        coAuthors: dto.coAuthors ?? [],
        paperKey: dto.paperKey,
        publicationDate: dto.publicationDate
          ? new Date(dto.publicationDate)
          : null,
        category: dto.category,
        privacyLevel: dto.privacyLevel ?? "PUBLIC",
        primaryAuthor: s(dto.primaryAuthor),
        institutionalAffiliation:
          s(dto.institutionalAffiliation) ?? s(profile.affiliation),
        documentType: dto.documentType,
        status: dto.status ?? "DRAFT",
      },
    });

    await this.prisma.researchPaperVersion.create({
      data: {
        paperId: paper.id,
        versionNumber: 1,
        paperKey: dto.paperKey,
        changeNote: "Initial upload",
        uploadedById: safeUserId,
      },
    });

    return paper;
  }

  async updatePaper(
    paperId: string,
    userId: string,
    userRole: string,
    dto: UpdateResearchPaperDto,
  ) {
    await this.requirePaperOwner(paperId, userId, userRole);
    return this.prisma.researchPaper.update({
      where: { id: assertUuid(paperId, "paperId") },
      data: {
        ...(dto.title !== undefined && { title: s(dto.title)! }),
        ...(dto.abstract !== undefined && { abstract: s(dto.abstract) }),
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.privacyLevel !== undefined && {
          privacyLevel: dto.privacyLevel,
        }),
        ...(dto.primaryAuthor !== undefined && {
          primaryAuthor: s(dto.primaryAuthor),
        }),
        ...(dto.coAuthors !== undefined && { coAuthors: dto.coAuthors }),
        ...(dto.institutionalAffiliation !== undefined && {
          institutionalAffiliation: s(dto.institutionalAffiliation),
        }),
        ...(dto.keywords !== undefined && { keywords: dto.keywords }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.publicationDate !== undefined && {
          publicationDate: new Date(dto.publicationDate),
        }),
      },
    });
  }

  async deletePaper(paperId: string, userId: string, userRole: string) {
    await this.requirePaperOwner(paperId, userId, userRole);
    await this.prisma.researchPaper.update({
      where: { id: assertUuid(paperId, "paperId") },
      data: { deletedAt: new Date() },
    });
    return { message: "Paper deleted" };
  }

  async uploadVersion(
    paperId: string,
    userId: string,
    userRole: string,
    dto: UploadPaperVersionDto,
  ) {
    await this.requirePaperOwner(paperId, userId, userRole);
    const safePaperId = assertUuid(paperId, "paperId");
    const safeUserId = assertUuid(userId, "userId");

    const lastVersion = await this.prisma.researchPaperVersion.findFirst({
      where: { paperId: safePaperId },
      orderBy: { versionNumber: "desc" },
    });
    const nextVersion = (lastVersion?.versionNumber ?? 0) + 1;

    await this.prisma.researchPaper.update({
      where: { id: safePaperId },
      data: { paperKey: dto.paperKey },
    });

    return this.prisma.researchPaperVersion.create({
      data: {
        paperId: safePaperId,
        versionNumber: nextVersion,
        paperKey: dto.paperKey,
        changeNote: s(dto.changeNote),
        uploadedById: safeUserId,
      },
    });
  }

  async getVersions(paperId: string, userId: string, userRole: string) {
    await this.requirePaperOwner(paperId, userId, userRole);
    return this.prisma.researchPaperVersion.findMany({
      where: { paperId: assertUuid(paperId, "paperId") },
      orderBy: { versionNumber: "desc" },
      include: {
        uploadedBy: {
          select: {
            id: true,
            profile: { select: { displayName: true, avatarKey: true } },
          },
        },
      },
    });
  }

  async recordDownload(paperId: string) {
    const paper = await this.prisma.researchPaper.findUnique({
      where: { id: assertUuid(paperId, "paperId"), deletedAt: null },
      select: { id: true, paperKey: true, privacyLevel: true, status: true },
    });
    if (!paper) throw new NotFoundException("Paper not found");
    if (paper.status !== "PUBLISHED" || paper.privacyLevel !== "PUBLIC") {
      throw new ForbiddenException("Paper is not publicly available");
    }
    await this.prisma.researchPaper.update({
      where: { id: paper.id },
      data: { downloadCount: { increment: 1 } },
    });
    return { paperKey: paper.paperKey };
  }

  private async requireProfile(userId: string) {
    const safeId = assertUuid(userId, "userId");
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId: safeId },
    });
    if (!profile) throw new ForbiddenException("Researcher profile not found");
    return profile;
  }

  private async requirePaperOwner(
    paperId: string,
    userId: string,
    userRole: string,
  ) {
    const paper = await this.prisma.researchPaper.findUnique({
      where: { id: assertUuid(paperId, "paperId") },
    });
    if (!paper || paper.deletedAt)
      throw new NotFoundException("Paper not found");
    if (
      paper.authorId !== assertUuid(userId, "userId") &&
      userRole !== "ADMIN"
    ) {
      throw new ForbiddenException("Insufficient permissions");
    }
    return paper;
  }
}
