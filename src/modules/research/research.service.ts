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
      },
      include: { researcher: true },
    });
  }

  async findAllPapers(query: PaginationQueryDto) {
    const where: any = { deletedAt: null };
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: "insensitive" } },
        { abstract: { contains: query.search, mode: "insensitive" } },
      ];
    }
    const [items, total] = await Promise.all([
      this.prisma.researchPaper.findMany({
        where,
        include: { researcher: true },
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

  async findOnePaper(id: string) {
    const paper = await this.prisma.researchPaper.findUnique({
      where: { id, deletedAt: null },
      include: { researcher: true },
    });
    if (!paper) throw new NotFoundException("Paper not found");
    return paper;
  }

  async updatePaper(id: string, userId: string, userRole: string, data: any) {
    const paper = await this.prisma.researchPaper.findUnique({ where: { id } });
    if (!paper || paper.deletedAt) throw new NotFoundException("Not found");
    if (paper.authorId !== userId && userRole !== "ADMIN")
      throw new ForbiddenException("Insufficient permissions");
    return this.prisma.researchPaper.update({
      where: { id },
      data: {
        title: data.title,
        abstract: data.abstract,
        keywords: data.keywords,
        coAuthors: data.coAuthors,
        publicationDate: data.publicationDate,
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

  async getResearcherProfile(id: string) {
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { id },
      include: { papers: { where: { deletedAt: null } } },
    });
    if (!profile) throw new NotFoundException("Researcher not found");
    // Apply visibility toggles
    const visibility = profile.visibility as Record<string, boolean>;
    const result: any = {
      id: profile.id,
      fullName: profile.fullName,
      profilePictureKey: profile.profilePictureKey,
    };
    if (visibility.biography !== false) result.biography = profile.biography;
    if (visibility.phone !== false) result.phone = profile.phone;
    if (visibility.telegram !== false) result.telegram = profile.telegram;
    if (visibility.socialLinks !== false)
      result.socialLinks = profile.socialLinks;
    if (visibility.education !== false) result.education = profile.education;
    if (visibility.awards !== false) result.awards = profile.awards;
    if (visibility.workExperience !== false)
      result.workExperience = profile.workExperience;
    result.papers = profile.papers;
    return result;
  }

  async updateResearcherProfile(userId: string, data: any) {
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw new NotFoundException("Profile not found");
    return this.prisma.researcherProfile.update({
      where: { userId },
      data: {
        fullName: data.fullName,
        profilePictureKey: data.profilePictureKey,
        biography: data.biography,
        phone: data.phone,
        telegram: data.telegram,
        socialLinks: data.socialLinks,
        education: data.education,
        awards: data.awards,
        workExperience: data.workExperience,
        visibility: data.visibility,
      },
    });
  }
}
