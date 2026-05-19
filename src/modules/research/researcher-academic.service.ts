import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import {
  CreateEducationDto,
  UpdateEducationDto,
  CreateAwardDto,
  UpdateAwardDto,
  CreateLinkedInstitutionDto,
  UpdateLinkedInstitutionDto,
  CreateGrantDto,
  UpdateGrantDto,
} from "./dto/academic-history.dto";

@Injectable()
export class ResearcherAcademicService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Education ────────────────────────────────────────────────────────────────

  async getEducation(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.prisma.researcherEducation.findMany({
      where: { researcherId: profile.id },
      orderBy: [{ yearOfGraduation: "desc" }, { createdAt: "desc" }],
    });
  }

  async addEducation(userId: string, dto: CreateEducationDto) {
    const profile = await this.requireProfile(userId);
    return this.prisma.researcherEducation.create({
      data: { researcherId: profile.id, ...dto },
    });
  }

  async updateEducation(
    userId: string,
    educationId: string,
    dto: UpdateEducationDto,
  ) {
    await this.requireOwnEducation(userId, educationId);
    return this.prisma.researcherEducation.update({
      where: { id: educationId },
      data: dto,
    });
  }

  async deleteEducation(userId: string, educationId: string) {
    await this.requireOwnEducation(userId, educationId);
    await this.prisma.researcherEducation.delete({
      where: { id: educationId },
    });
    return { message: "Education entry deleted" };
  }

  // ─── Awards ───────────────────────────────────────────────────────────────────

  async getAwards(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.prisma.researcherAward.findMany({
      where: { researcherId: profile.id },
      orderBy: [{ yearReceived: "desc" }, { createdAt: "desc" }],
    });
  }

  async addAward(userId: string, dto: CreateAwardDto) {
    const profile = await this.requireProfile(userId);
    return this.prisma.researcherAward.create({
      data: { researcherId: profile.id, ...dto },
    });
  }

  async updateAward(userId: string, awardId: string, dto: UpdateAwardDto) {
    await this.requireOwnAward(userId, awardId);
    return this.prisma.researcherAward.update({
      where: { id: awardId },
      data: dto,
    });
  }

  async deleteAward(userId: string, awardId: string) {
    await this.requireOwnAward(userId, awardId);
    await this.prisma.researcherAward.delete({ where: { id: awardId } });
    return { message: "Award deleted" };
  }

  // ─── Linked Institutions ──────────────────────────────────────────────────────

  async getLinkedInstitutions(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.prisma.linkedInstitution.findMany({
      where: { researcherId: profile.id },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }],
    });
  }

  async linkInstitution(userId: string, dto: CreateLinkedInstitutionDto) {
    const profile = await this.requireProfile(userId);

    if (dto.isPrimary) {
      await this.prisma.linkedInstitution.updateMany({
        where: { researcherId: profile.id, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    return this.prisma.linkedInstitution.create({
      data: {
        researcherId: profile.id,
        organization: dto.organization,
        roleTitle: dto.roleTitle,
        isPrimary: dto.isPrimary ?? false,
        requestStatus: "PENDING",
      },
    });
  }

  async updateLinkedInstitution(
    userId: string,
    institutionId: string,
    dto: UpdateLinkedInstitutionDto,
  ) {
    const profile = await this.requireOwnInstitution(userId, institutionId);

    if (dto.isPrimary) {
      await this.prisma.linkedInstitution.updateMany({
        where: {
          researcherId: profile.researcherId,
          isPrimary: true,
          id: { not: institutionId },
        },
        data: { isPrimary: false },
      });
    }

    return this.prisma.linkedInstitution.update({
      where: { id: institutionId },
      data: dto,
    });
  }

  async removeLinkedInstitution(userId: string, institutionId: string) {
    await this.requireOwnInstitution(userId, institutionId);
    await this.prisma.linkedInstitution.delete({
      where: { id: institutionId },
    });
    return { message: "Institution link removed" };
  }

  // ─── Grants (private — never exposed publicly) ────────────────────────────────

  async getGrants(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.prisma.researchGrant.findMany({
      where: { researcherId: profile.id },
      orderBy: { createdAt: "desc" },
    });
  }

  async addGrant(userId: string, dto: CreateGrantDto) {
    const profile = await this.requireProfile(userId);
    return this.prisma.researchGrant.create({
      data: {
        researcherId: profile.id,
        projectTitle: dto.projectTitle,
        fundingBody: dto.fundingBody,
        grantAmount:
          dto.grantAmount !== undefined ? String(dto.grantAmount) : null,
        grantCurrency: dto.grantCurrency ?? "USD",
        verificationLink: dto.verificationLink,
      },
    });
  }

  async updateGrant(userId: string, grantId: string, dto: UpdateGrantDto) {
    await this.requireOwnGrant(userId, grantId);
    return this.prisma.researchGrant.update({
      where: { id: grantId },
      data: {
        ...(dto.projectTitle !== undefined && {
          projectTitle: dto.projectTitle,
        }),
        ...(dto.fundingBody !== undefined && { fundingBody: dto.fundingBody }),
        ...(dto.grantAmount !== undefined && {
          grantAmount: String(dto.grantAmount),
        }),
        ...(dto.grantCurrency !== undefined && {
          grantCurrency: dto.grantCurrency,
        }),
        ...(dto.verificationLink !== undefined && {
          verificationLink: dto.verificationLink,
        }),
      },
    });
  }

  async deleteGrant(userId: string, grantId: string) {
    await this.requireOwnGrant(userId, grantId);
    await this.prisma.researchGrant.delete({ where: { id: grantId } });
    return { message: "Grant deleted" };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  private async requireProfile(userId: string) {
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw new ForbiddenException("Researcher profile not found");
    return profile;
  }

  private async requireOwnEducation(userId: string, educationId: string) {
    const profile = await this.requireProfile(userId);
    const entry = await this.prisma.researcherEducation.findUnique({
      where: { id: educationId },
    });
    if (!entry || entry.researcherId !== profile.id) {
      throw new NotFoundException("Education entry not found");
    }
    return entry;
  }

  private async requireOwnAward(userId: string, awardId: string) {
    const profile = await this.requireProfile(userId);
    const award = await this.prisma.researcherAward.findUnique({
      where: { id: awardId },
    });
    if (!award || award.researcherId !== profile.id) {
      throw new NotFoundException("Award not found");
    }
    return award;
  }

  private async requireOwnInstitution(userId: string, institutionId: string) {
    const profile = await this.requireProfile(userId);
    const inst = await this.prisma.linkedInstitution.findUnique({
      where: { id: institutionId },
    });
    if (!inst || inst.researcherId !== profile.id) {
      throw new NotFoundException("Institution link not found");
    }
    return inst;
  }

  private async requireOwnGrant(userId: string, grantId: string) {
    const profile = await this.requireProfile(userId);
    const grant = await this.prisma.researchGrant.findUnique({
      where: { id: grantId },
    });
    if (!grant || grant.researcherId !== profile.id) {
      throw new NotFoundException("Grant not found");
    }
    return grant;
  }
}
