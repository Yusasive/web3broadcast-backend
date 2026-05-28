import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import {
  CreateCareerRoadmapDto,
  UpdateCareerRoadmapDto,
} from "./dto/career-roadmap.dto";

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
        positionTitle: s(dto.positionTitle)!,
        organization: s(dto.organization)!,
        startDate: new Date(dto.startDate),
        endDate: dto.isPresent
          ? null
          : dto.endDate
            ? new Date(dto.endDate)
            : null,
        isPresent: dto.isPresent ?? false,
        researchFocus: s(dto.researchFocus),
        linkEmail: s(dto.linkEmail),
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
      where: { id: assertUuid(entryId, "entryId") },
      data: {
        ...(dto.appointmentType !== undefined && {
          appointmentType: dto.appointmentType,
        }),
        ...(dto.positionTitle !== undefined && {
          positionTitle: s(dto.positionTitle)!,
        }),
        ...(dto.organization !== undefined && {
          organization: s(dto.organization)!,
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
          researchFocus: s(dto.researchFocus),
        }),
        ...(dto.linkEmail !== undefined && { linkEmail: s(dto.linkEmail) }),
        ...(dto.imageKey !== undefined && { imageKey: dto.imageKey }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
    });
  }

  async deleteCareerEntry(userId: string, entryId: string) {
    await this.requireOwnEntry(userId, entryId);
    await this.prisma.careerRoadmap.delete({
      where: { id: assertUuid(entryId, "entryId") },
    });
    return { message: "Career entry deleted" };
  }

  private async requireProfile(userId: string) {
    const safeId = assertUuid(userId, "userId");
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId: safeId },
    });
    if (!profile) throw new ForbiddenException("Researcher profile not found");
    return profile;
  }

  private async requireOwnEntry(userId: string, entryId: string) {
    const profile = await this.requireProfile(userId);
    const entry = await this.prisma.careerRoadmap.findUnique({
      where: { id: assertUuid(entryId, "entryId") },
    });
    if (!entry || entry.researcherId !== profile.id) {
      throw new NotFoundException("Career entry not found");
    }
    return entry;
  }
}
