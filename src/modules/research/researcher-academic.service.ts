import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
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
      data: {
        researcherId: profile.id,
        institution: s(dto.institution)!,
        degreeType: s(dto.degreeType)!,
        yearOfGraduation: dto.yearOfGraduation,
        location: s(dto.location),
      },
    });
  }

  async updateEducation(
    userId: string,
    educationId: string,
    dto: UpdateEducationDto,
  ) {
    await this.requireOwnEducation(userId, educationId);
    return this.prisma.researcherEducation.update({
      where: { id: assertUuid(educationId, "educationId") },
      data: {
        ...(dto.institution !== undefined && {
          institution: s(dto.institution)!,
        }),
        ...(dto.degreeType !== undefined && { degreeType: s(dto.degreeType)! }),
        ...(dto.yearOfGraduation !== undefined && {
          yearOfGraduation: dto.yearOfGraduation,
        }),
        ...(dto.location !== undefined && { location: s(dto.location) }),
      },
    });
  }

  async deleteEducation(userId: string, educationId: string) {
    await this.requireOwnEducation(userId, educationId);
    await this.prisma.researcherEducation.delete({
      where: { id: assertUuid(educationId, "educationId") },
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
      data: {
        researcherId: profile.id,
        awardTitle: s(dto.awardTitle)!,
        institution: s(dto.institution)!,
        yearReceived: dto.yearReceived,
        officialLink: s(dto.officialLink),
      },
    });
  }

  async updateAward(userId: string, awardId: string, dto: UpdateAwardDto) {
    await this.requireOwnAward(userId, awardId);
    return this.prisma.researcherAward.update({
      where: { id: assertUuid(awardId, "awardId") },
      data: {
        ...(dto.awardTitle !== undefined && { awardTitle: s(dto.awardTitle)! }),
        ...(dto.institution !== undefined && {
          institution: s(dto.institution)!,
        }),
        ...(dto.yearReceived !== undefined && {
          yearReceived: dto.yearReceived,
        }),
        ...(dto.officialLink !== undefined && {
          officialLink: s(dto.officialLink),
        }),
      },
    });
  }

  async deleteAward(userId: string, awardId: string) {
    await this.requireOwnAward(userId, awardId);
    await this.prisma.researcherAward.delete({
      where: { id: assertUuid(awardId, "awardId") },
    });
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
        organization: s(dto.organization)!,
        roleTitle: s(dto.roleTitle)!,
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
    const inst = await this.requireOwnInstitution(userId, institutionId);

    if (dto.isPrimary) {
      await this.prisma.linkedInstitution.updateMany({
        where: {
          researcherId: inst.researcherId,
          isPrimary: true,
          id: { not: assertUuid(institutionId, "institutionId") },
        },
        data: { isPrimary: false },
      });
    }

    return this.prisma.linkedInstitution.update({
      where: { id: assertUuid(institutionId, "institutionId") },
      data: {
        ...(dto.organization !== undefined && {
          organization: s(dto.organization)!,
        }),
        ...(dto.roleTitle !== undefined && { roleTitle: s(dto.roleTitle)! }),
        ...(dto.isPrimary !== undefined && { isPrimary: dto.isPrimary }),
      },
    });
  }

  async removeLinkedInstitution(userId: string, institutionId: string) {
    await this.requireOwnInstitution(userId, institutionId);
    await this.prisma.linkedInstitution.delete({
      where: { id: assertUuid(institutionId, "institutionId") },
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
        projectTitle: s(dto.projectTitle)!,
        fundingBody: s(dto.fundingBody)!,
        grantAmount:
          dto.grantAmount !== undefined ? String(dto.grantAmount) : null,
        grantCurrency: dto.grantCurrency ?? "USD",
        verificationLink: s(dto.verificationLink),
      },
    });
  }

  async updateGrant(userId: string, grantId: string, dto: UpdateGrantDto) {
    await this.requireOwnGrant(userId, grantId);
    return this.prisma.researchGrant.update({
      where: { id: assertUuid(grantId, "grantId") },
      data: {
        ...(dto.projectTitle !== undefined && {
          projectTitle: s(dto.projectTitle)!,
        }),
        ...(dto.fundingBody !== undefined && {
          fundingBody: s(dto.fundingBody)!,
        }),
        ...(dto.grantAmount !== undefined && {
          grantAmount: String(dto.grantAmount),
        }),
        ...(dto.grantCurrency !== undefined && {
          grantCurrency: dto.grantCurrency,
        }),
        ...(dto.verificationLink !== undefined && {
          verificationLink: s(dto.verificationLink),
        }),
      },
    });
  }

  async deleteGrant(userId: string, grantId: string) {
    await this.requireOwnGrant(userId, grantId);
    await this.prisma.researchGrant.delete({
      where: { id: assertUuid(grantId, "grantId") },
    });
    return { message: "Grant deleted" };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  private async requireProfile(userId: string) {
    const safeId = assertUuid(userId, "userId");
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId: safeId },
    });
    if (!profile) throw new ForbiddenException("Researcher profile not found");
    return profile;
  }

  private async requireOwnEducation(userId: string, educationId: string) {
    const profile = await this.requireProfile(userId);
    const entry = await this.prisma.researcherEducation.findUnique({
      where: { id: assertUuid(educationId, "educationId") },
    });
    if (!entry || entry.researcherId !== profile.id) {
      throw new NotFoundException("Education entry not found");
    }
    return entry;
  }

  private async requireOwnAward(userId: string, awardId: string) {
    const profile = await this.requireProfile(userId);
    const award = await this.prisma.researcherAward.findUnique({
      where: { id: assertUuid(awardId, "awardId") },
    });
    if (!award || award.researcherId !== profile.id) {
      throw new NotFoundException("Award not found");
    }
    return award;
  }

  private async requireOwnInstitution(userId: string, institutionId: string) {
    const profile = await this.requireProfile(userId);
    const inst = await this.prisma.linkedInstitution.findUnique({
      where: { id: assertUuid(institutionId, "institutionId") },
    });
    if (!inst || inst.researcherId !== profile.id) {
      throw new NotFoundException("Institution link not found");
    }
    return inst;
  }

  private async requireOwnGrant(userId: string, grantId: string) {
    const profile = await this.requireProfile(userId);
    const grant = await this.prisma.researchGrant.findUnique({
      where: { id: assertUuid(grantId, "grantId") },
    });
    if (!grant || grant.researcherId !== profile.id) {
      throw new NotFoundException("Grant not found");
    }
    return grant;
  }
}
