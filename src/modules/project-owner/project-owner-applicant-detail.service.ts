import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import {
  AddApplicationNoteDto,
  ResolveRescheduleDto,
} from "./dto/project-owner.dto";

const PIPELINE_ORDER = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "DECISION",
] as const;

const STAGE_LABEL: Record<string, string> = {
  APPLIED: "New",
  SCREENING: "In Review",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  DECISION: "Decision",
  REJECTED: "Rejected",
};

const ACTION_LABELS: Record<string, string> = {
  APPLICATION_RECEIVED: "Application Received",
  STAGE_CHANGE: "Stage Updated",
  INTERVIEW_SCHEDULED: "Interview Scheduled",
  CHECKED_IN: "Checked In",
  NOTE_ADDED: "Note Added",
  RESCHEDULE_APPROVED: "Reschedule Approved",
  RESCHEDULE_REJECTED: "Reschedule Rejected",
};

@Injectable()
export class ProjectOwnerApplicantDetailService {
  constructor(
    private prisma: PrismaService,
    private storageService: StorageService,
  ) {}

  private async _getOwnedApplication(appId: string, userId: string) {
    const app = await this.prisma.jobApplication.findFirst({
      where: { id: appId, job: { ownerId: userId, deletedAt: null } },
      include: {
        job: {
          select: { id: true, title: true, slug: true, requiredSkills: true },
        },
        applicant: {
          select: {
            id: true,
            email: true,
            profile: {
              select: {
                firstName: true,
                lastName: true,
                username: true,
                avatarKey: true,
                location: true,
                country: true,
                bio: true,
              },
            },
          },
        },
        rescheduleRequests: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!app) throw new NotFoundException("Job application not found");
    return app;
  }

  async getDetail(appId: string, userId: string) {
    const app = await this._getOwnedApplication(appId, userId);
    const p = app.applicant.profile;

    const skillKeywords = (app.job.requiredSkills ?? "")
      .split(/[,/\n]/)
      .map((k) => k.trim())
      .filter((k) => k.length >= 2);
    const applicantText =
      `${app.coverLetter ?? ""} ${p?.bio ?? ""}`.toLowerCase();
    const skillsMatch = skillKeywords.map((skill) => ({
      skill,
      matched: applicantText.includes(skill.toLowerCase()),
    }));

    // Pipeline strip: New, In Review, Interview, Offer, Rejected, Withdrawn.
    const strip = [
      "APPLIED",
      "SCREENING",
      "INTERVIEW",
      "OFFER",
      "REJECTED",
    ] as const;
    const idx = strip.indexOf(app.currentStage as any);
    const effective = app.currentStage === "DECISION" ? 3 : idx;
    const pipeline = [
      ...strip.map((st, i) => ({
        stage: st,
        selectable: !app.withdrawnAt,
        label: STAGE_LABEL[st],
        state: app.withdrawnAt
          ? i <= Math.max(effective, 0) && st !== "REJECTED"
            ? "done"
            : "upcoming"
          : st === "REJECTED"
            ? app.currentStage === "REJECTED"
              ? "current"
              : "upcoming"
            : app.currentStage === "REJECTED"
              ? "upcoming"
              : i < effective
                ? "done"
                : i === effective
                  ? "current"
                  : "upcoming",
      })),
      {
        stage: "WITHDRAWN",
        label: "Withdrawn",
        // Withdrawing is the applicant's own action, so the owner can't pick it.
        selectable: false,
        state: app.withdrawnAt ? "current" : "upcoming",
      },
    ];

    const mb = (app.matchBreakdown ?? {}) as Record<string, number>;
    const researcher = await this.prisma.researcherProfile.findUnique({
      where: { userId: app.applicant.id },
      select: {
        workExperience: true,
        educationHistory: {
          select: {
            institution: true,
            degreeType: true,
            yearOfGraduation: true,
            location: true,
          },
          orderBy: { yearOfGraduation: "desc" },
        },
      },
    });

    return {
      id: app.id,
      header: {
        jobTitle: app.job.title,
        stage: app.currentStage,
        stageLabel: STAGE_LABEL[app.currentStage] ?? app.currentStage,
        checkedIn: app.interviewCheckedIn,
        withdrawn: !!app.withdrawnAt,
      },
      pipeline,
      matchAnalysis: {
        overall: app.matchScore,
        technical: mb.technical ?? null,
        experience: mb.experience ?? null,
        culture: mb.culture ?? null,
        communication: mb.communication ?? null,
      },
      resume: this.resumeView(app, researcher),
      applicant: {
        id: app.applicant.id,
        name:
          `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
          p?.username ||
          null,
        username: p?.username ?? null,
        email: app.applicant.email,
        avatarKey: p?.avatarKey ?? null,
        location: [p?.location, p?.country].filter(Boolean).join(", ") || null,
      },
      job: { id: app.job.id, title: app.job.title, slug: app.job.slug },
      stage: app.currentStage,
      status: app.withdrawnAt ? "withdrawn" : app.status,
      matchScore: app.matchScore,
      matchBreakdown: app.matchBreakdown,
      skillsMatch,
      coverLetter: app.coverLetter,
      resumeKey: app.resumeKey,
      interviewDate: app.interviewDate,
      interviewLocation: app.interviewLocation,
      interviewCheckedIn: app.interviewCheckedIn,
      conversationId: app.conversationId,
      appliedAt: app.createdAt,
      rescheduleRequests: app.rescheduleRequests,
    };
  }

  /** Structured resume from the application; falls back to a researcher profile when none was sent. */
  private resumeView(
    app: { resumeKey: string | null; resumeData: unknown },
    researcher: { workExperience: unknown; educationHistory: unknown[] } | null,
  ) {
    const data = (app.resumeData ?? null) as {
      experience?: unknown[];
      education?: unknown[];
    } | null;
    const hasData = !!(data?.experience?.length || data?.education?.length);
    const profileExperience = Array.isArray(researcher?.workExperience)
      ? (researcher!.workExperience as unknown[])
      : [];
    const profileEducation = researcher?.educationHistory ?? [];
    const fromProfile =
      !hasData && (profileExperience.length > 0 || profileEducation.length > 0);
    return {
      downloadAvailable: !!app.resumeKey,
      source: hasData ? "APPLICATION" : fromProfile ? "PROFILE" : null,
      experience: hasData ? (data!.experience ?? []) : profileExperience,
      education: hasData ? (data!.education ?? []) : profileEducation,
    };
  }

  async getResumeUrl(appId: string, userId: string) {
    const app = await this._getOwnedApplication(appId, userId);
    if (!app.resumeKey) {
      throw new NotFoundException("No resume uploaded for this application");
    }
    const url = await this.storageService.getPresignedDownloadUrl(
      app.resumeKey,
    );
    return { url };
  }

  async advanceStage(appId: string, userId: string) {
    const app = await this._getOwnedApplication(appId, userId);
    const currentIndex = PIPELINE_ORDER.indexOf(app.currentStage as any);
    if (currentIndex === -1 || currentIndex === PIPELINE_ORDER.length - 1) {
      throw new BadRequestException(
        "Application is already at the final pipeline stage",
      );
    }
    const nextStage = PIPELINE_ORDER[currentIndex + 1];

    const updated = await this.prisma.jobApplication.update({
      where: { id: appId },
      data: { currentStage: nextStage },
    });

    await this.prisma.applicationActivity.create({
      data: {
        applicationId: appId,
        actorId: userId,
        action: "STAGE_CHANGE",
        fromStage: app.currentStage,
        toStage: nextStage,
      },
    });

    return updated;
  }

  async checkIn(appId: string, userId: string) {
    const app = await this._getOwnedApplication(appId, userId);
    if (app.currentStage !== "INTERVIEW") {
      throw new BadRequestException(
        "Application must be in the Interview stage to check in",
      );
    }

    const updated = await this.prisma.jobApplication.update({
      where: { id: appId },
      data: { interviewCheckedIn: true },
    });

    await this.prisma.applicationActivity.create({
      data: { applicationId: appId, actorId: userId, action: "CHECKED_IN" },
    });

    return updated;
  }

  async resolveReschedule(
    appId: string,
    rescheduleId: string,
    userId: string,
    dto: ResolveRescheduleDto,
  ) {
    const app = await this._getOwnedApplication(appId, userId);
    const request = app.rescheduleRequests.find((r) => r.id === rescheduleId);
    if (!request) throw new NotFoundException("Reschedule request not found");
    if (request.status !== "PENDING") {
      throw new BadRequestException(
        "This reschedule request has already been resolved",
      );
    }

    if (dto.action === "approve") {
      const [, updatedRequest] = await this.prisma.$transaction([
        this.prisma.jobApplication.update({
          where: { id: appId },
          data: {
            interviewDate: request.requestedDate,
            interviewCheckedIn: false,
          },
        }),
        this.prisma.interviewReschedule.update({
          where: { id: rescheduleId },
          data: { status: "APPROVED" },
        }),
      ]);

      await this.prisma.applicationActivity.create({
        data: {
          applicationId: appId,
          actorId: userId,
          action: "RESCHEDULE_APPROVED",
          note: dto.responseNote ?? null,
        },
      });

      return updatedRequest;
    }

    const updatedRequest = await this.prisma.interviewReschedule.update({
      where: { id: rescheduleId },
      data: { status: "REJECTED" },
    });

    await this.prisma.applicationActivity.create({
      data: {
        applicationId: appId,
        actorId: userId,
        action: "RESCHEDULE_REJECTED",
        note: dto.responseNote ?? null,
      },
    });

    return updatedRequest;
  }

  async listNotes(appId: string, userId: string) {
    await this._getOwnedApplication(appId, userId);
    const notes = await this.prisma.applicationNote.findMany({
      where: { applicationId: appId },
      include: {
        author: {
          select: {
            profile: {
              select: { firstName: true, lastName: true, username: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return notes.map((n) => ({
      id: n.id,
      body: n.body,
      author: this._formatName(n.author.profile),
      createdAt: n.createdAt,
    }));
  }

  async addNote(appId: string, userId: string, dto: AddApplicationNoteDto) {
    await this._getOwnedApplication(appId, userId);
    const note = await this.prisma.applicationNote.create({
      data: { applicationId: appId, authorId: userId, body: dto.body },
      include: {
        author: {
          select: {
            profile: {
              select: { firstName: true, lastName: true, username: true },
            },
          },
        },
      },
    });

    await this.prisma.applicationActivity.create({
      data: { applicationId: appId, actorId: userId, action: "NOTE_ADDED" },
    });

    return {
      id: note.id,
      body: note.body,
      author: this._formatName(note.author.profile),
      createdAt: note.createdAt,
    };
  }

  async listHistory(appId: string, userId: string) {
    await this._getOwnedApplication(appId, userId);
    const activities = await this.prisma.applicationActivity.findMany({
      where: { applicationId: appId },
      include: {
        actor: {
          select: {
            profile: {
              select: { firstName: true, lastName: true, username: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return activities.map((a) => ({
      id: a.id,
      action: a.action,
      label: ACTION_LABELS[a.action] ?? a.action,
      fromStage: a.fromStage,
      toStage: a.toStage,
      note: a.note,
      actor: a.actor ? this._formatName(a.actor.profile) : "System",
      createdAt: a.createdAt,
    }));
  }

  private _formatName(
    p?: {
      firstName?: string | null;
      lastName?: string | null;
      username?: string | null;
    } | null,
  ) {
    return (
      `${p?.firstName ?? ""} ${p?.lastName ?? ""}`.trim() ||
      p?.username ||
      "Unknown"
    );
  }
}
