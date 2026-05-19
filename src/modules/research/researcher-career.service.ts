import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import {
  CreateCareerRoadmapDto,
  UpdateCareerRoadmapDto,
} from "./dto/career-roadmap.dto";

@Injectable()
export class ResearcherCareerService {
  constructor(private readonly prisma: PrismaService) {}

  async getCareerRoadmap(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.prisma.careerRoadmap.findMany({
      where: { researcherId: profile.id },
      orderBy: { startDate: "desc" },
    });
  }

  async addCareerEntry(userId: string, dto: CreateCareerRoadmapDto) {
    const profile = await this.requireProfile(userId);
    return this.prisma.careerRoadmap.create({
      data: {
        researcherId: profile.id,
        appointmentType: dto.appointmentType,
        positionTitle: dto.positionTitle,
        organization: dto.organization,
        startDate: new Date(dto.startDate),
        endDate: dto.isPresent
          ? null
          : dto.endDate
            ? new Date(dto.endDate)
            : null,
        isPresent: dto.isPresent ?? false,
        researchFocus: dto.researchFocus,
        linkEmail: dto.linkEmail,
        imageKey: dto.imageKey,
        status: dto.status ?? "DRAFT",
      },
    });
  }

  async updateCareerEntry(
    userId: string,
    entryId: string,
    dto: UpdateCareerRoadmapDto,
  ) {
    await this.requireOwnEntry(userId, entryId);
    return this.prisma.careerRoadmap.update({
      where: { id: entryId },
      data: {
        ...(dto.appointmentType !== undefined && {
          appointmentType: dto.appointmentType,
        }),
        ...(dto.positionTitle !== undefined && {
          positionTitle: dto.positionTitle,
        }),
        ...(dto.organization !== undefined && {
          organization: dto.organization,
        }),
        ...(dto.startDate !== undefined && {
          startDate: new Date(dto.startDate),
        }),
        ...(dto.isPresent !== undefined && {
          isPresent: dto.isPresent,
          endDate: dto.isPresent
            ? null
            : dto.endDate
              ? new Date(dto.endDate)
              : undefined,
        }),
        ...(dto.endDate !== undefined &&
          !dto.isPresent && { endDate: new Date(dto.endDate) }),
        ...(dto.researchFocus !== undefined && {
          researchFocus: dto.researchFocus,
        }),
        ...(dto.linkEmail !== undefined && { linkEmail: dto.linkEmail }),
        ...(dto.imageKey !== undefined && { imageKey: dto.imageKey }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
    });
  }

  async deleteCareerEntry(userId: string, entryId: string) {
    await this.requireOwnEntry(userId, entryId);
    await this.prisma.careerRoadmap.delete({ where: { id: entryId } });
    return { message: "Career entry deleted" };
  }

  private async requireProfile(userId: string) {
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw new ForbiddenException("Researcher profile not found");
    return profile;
  }

  private async requireOwnEntry(userId: string, entryId: string) {
    const profile = await this.requireProfile(userId);
    const entry = await this.prisma.careerRoadmap.findUnique({
      where: { id: entryId },
    });
    if (!entry || entry.researcherId !== profile.id) {
      throw new NotFoundException("Career entry not found");
    }
    return entry;
  }
}
