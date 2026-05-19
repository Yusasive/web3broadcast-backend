import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { PaginationQueryDto } from "../../common/dto";

@Injectable()
export class ResearchService {
  constructor(private prisma: PrismaService) {}

  // ─── Public: list published papers ──────────────────────────────────────────

  async findAllPapers(query: PaginationQueryDto) {
    const where: any = {
      deletedAt: null,
      status: "PUBLISHED",
      privacyLevel: "PUBLIC",
    };
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { abstract: { contains: query.search, mode: "insensitive" } },
      ];
    }
    const [items, total] = await Promise.all([
      this.prisma.researchPaper.findMany({
        where,
        include: {
          researcher: {
            select: {
              fullName: true,
              affiliation: true,
              profilePictureKey: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.researchPaper.count({ where }),
    ]);
    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };
  }

  // ─── Public: paper detail ────────────────────────────────────────────────────

  async findOnePaper(id: string) {
    const paper = await this.prisma.researchPaper.findUnique({
      where: { id, deletedAt: null },
      include: {
        researcher: {
          select: {
            fullName: true,
            affiliation: true,
            profilePictureKey: true,
            orcid: true,
          },
        },
      },
    });
    if (!paper) throw new NotFoundException("Paper not found");
    if (paper.status !== "PUBLISHED" || paper.privacyLevel !== "PUBLIC") {
      throw new NotFoundException("Paper not found");
    }
    await this.prisma.researchPaper.update({
      where: { id },
      data: { viewCount: { increment: 1 } },
    });
    return paper;
  }

  // ─── Public: researcher profile ──────────────────────────────────────────────

  async getResearcherProfile(id: string) {
    const profile = await this.prisma.researcherProfile.findFirst({
      where: { OR: [{ id }, { userId: id }] },
      include: {
        papers: {
          where: {
            deletedAt: null,
            status: "PUBLISHED",
            privacyLevel: "PUBLIC",
          },
          select: {
            id: true,
            title: true,
            abstract: true,
            keywords: true,
            publicationDate: true,
            downloadCount: true,
            viewCount: true,
            createdAt: true,
          },
        },
        educationHistory: true,
        awardsHistory: true,
        linkedInstitutions: { where: { requestStatus: "APPROVED" } },
        careerRoadmap: {
          where: { status: "SAVED" },
          orderBy: { startDate: "desc" },
        },
      },
    });
    if (!profile) throw new NotFoundException("Researcher not found");

    const visibility = profile.visibility as Record<string, boolean>;
    const result: any = {
      id: profile.id,
      userId: profile.userId,
      fullName: profile.fullName,
      profilePictureKey: profile.profilePictureKey,
      orcid: profile.orcid,
      affiliation: profile.affiliation,
    };
    if (visibility.biography !== false) result.biography = profile.biography;
    if (visibility.phone !== false) result.phone = profile.phone;
    if (visibility.telegram !== false) result.telegram = profile.telegram;
    if (visibility.socialLinks !== false)
      result.socialLinks = profile.socialLinks;
    if (visibility.education !== false)
      result.educationHistory = profile.educationHistory;
    if (visibility.awards !== false)
      result.awardsHistory = profile.awardsHistory;
    if (visibility.workExperience !== false)
      result.careerRoadmap = profile.careerRoadmap;
    if (visibility.institutions !== false)
      result.linkedInstitutions = profile.linkedInstitutions;
    result.papers = profile.papers;
    return result;
  }

  // ─── Authenticated: update own profile ──────────────────────────────────────

  async updateResearcherProfile(userId: string, data: any) {
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw new NotFoundException("Profile not found");
    return this.prisma.researcherProfile.update({
      where: { userId },
      data: {
        ...(data.fullName !== undefined && { fullName: data.fullName }),
        ...(data.profilePictureKey !== undefined && {
          profilePictureKey: data.profilePictureKey,
        }),
        ...(data.biography !== undefined && { biography: data.biography }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.telegram !== undefined && { telegram: data.telegram }),
        ...(data.affiliation !== undefined && {
          affiliation: data.affiliation,
        }),
        ...(data.orcid !== undefined && { orcid: data.orcid }),
        ...(data.socialLinks !== undefined && {
          socialLinks: data.socialLinks,
        }),
        ...(data.visibility !== undefined && { visibility: data.visibility }),
      },
    });
  }

  // ─── Deprecated passthrough (kept for backward compat, use library service) ──

  async createPaper(researcherId: string, data: any) {
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId: researcherId },
    });
    if (!profile) throw new ForbiddenException("Researcher profile not found");
    return this.prisma.researchPaper.create({
      data: {
        researcherId: profile.id,
        authorId: researcherId,
        title: data.title,
        abstract: data.abstract,
        keywords: data.keywords || [],
        coAuthors: data.coAuthors || [],
        paperKey: data.paperKey,
        publicationDate: data.publicationDate,
        status: data.status ?? "DRAFT",
      },
      include: { researcher: true },
    });
  }

  async updatePaper(id: string, userId: string, userRole: string, data: any) {
    const paper = await this.prisma.researchPaper.findUnique({ where: { id } });
    if (!paper || paper.deletedAt) throw new NotFoundException("Not found");
    if (paper.authorId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    return this.prisma.researchPaper.update({
      where: { id },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.abstract !== undefined && { abstract: data.abstract }),
        ...(data.keywords !== undefined && { keywords: data.keywords }),
        ...(data.coAuthors !== undefined && { coAuthors: data.coAuthors }),
        ...(data.publicationDate !== undefined && {
          publicationDate: data.publicationDate,
        }),
        ...(data.status !== undefined && { status: data.status }),
      },
      include: { researcher: true },
    });
  }

  async removePaper(id: string, userId: string, userRole: string) {
    const paper = await this.prisma.researchPaper.findUnique({ where: { id } });
    if (!paper || paper.deletedAt) throw new NotFoundException("Not found");
    if (paper.authorId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    await this.prisma.researchPaper.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { message: "Paper deleted" };
  }
}
