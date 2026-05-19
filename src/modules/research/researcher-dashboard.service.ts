import { Injectable, ForbiddenException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

type ProfileCompletionItem = { label: string; completed: boolean };

@Injectable()
export class ResearcherDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(userId: string) {
    const profile = await this.prisma.researcherProfile.findUnique({
      where: { userId },
      include: {
        papers: {
          where: { deletedAt: null },
          select: { id: true, title: true, status: true, createdAt: true },
        },
        educationHistory: { select: { id: true } },
        awardsHistory: { select: { id: true } },
        linkedInstitutions: { select: { id: true, requestStatus: true } },
        grants: { select: { id: true } },
        careerRoadmap: { select: { id: true } },
      },
    });

    if (!profile) throw new ForbiddenException("Researcher profile not found");

    const [
      publishedPapersCount,
      downloadAgg,
      viewAgg,
      recentPapers,
      recentCareer,
      recentEducation,
    ] = await Promise.all([
      this.prisma.researchPaper.count({
        where: {
          researcherId: profile.id,
          status: "PUBLISHED",
          deletedAt: null,
        },
      }),
      this.prisma.researchPaper.aggregate({
        where: { researcherId: profile.id, deletedAt: null },
        _sum: { downloadCount: true },
      }),
      this.prisma.researchPaper.aggregate({
        where: { researcherId: profile.id, deletedAt: null },
        _sum: { viewCount: true },
      }),
      this.prisma.researchPaper.findMany({
        where: { researcherId: profile.id, deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, title: true, status: true, createdAt: true },
      }),
      this.prisma.careerRoadmap.findMany({
        where: { researcherId: profile.id },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: {
          id: true,
          positionTitle: true,
          organization: true,
          createdAt: true,
        },
      }),
      this.prisma.researcherEducation.findMany({
        where: { researcherId: profile.id },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: {
          id: true,
          institution: true,
          degreeType: true,
          createdAt: true,
        },
      }),
    ]);

    const authScore = this.computeAuthScore(profile, publishedPapersCount);
    const accountCompletion = this.computeAccountCompletion(profile);

    const recentActivity = [
      ...recentPapers.map((p) => ({
        id: p.id,
        type: "PAPER_UPLOADED",
        title: p.title,
        subtitle: `Status: ${p.status}`,
        createdAt: p.createdAt,
      })),
      ...recentCareer.map((c) => ({
        id: c.id,
        type: "CAREER_ENTRY_ADDED",
        title: `${c.positionTitle} at ${c.organization}`,
        subtitle: "Career Roadmap",
        createdAt: c.createdAt,
      })),
      ...recentEducation.map((e) => ({
        id: e.id,
        type: "EDUCATION_ADDED",
        title: `${e.degreeType} — ${e.institution}`,
        subtitle: "Education History",
        createdAt: e.createdAt,
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .slice(0, 10);

    return {
      kpis: {
        publishedPapers: publishedPapersCount,
        totalDownloads: Number(downloadAgg._sum.downloadCount ?? 0),
        activityViews: Number(viewAgg._sum.viewCount ?? 0),
        authScore,
      },
      recentActivity,
      accountCompletion,
    };
  }

  private computeAuthScore(profile: any, publishedPapers: number): number {
    let score = 0;
    if (profile.profilePictureKey) score += 10;
    if (profile.biography) score += 10;
    if (profile.orcid) score += 10;
    if (profile.affiliation) score += 10;
    if ((profile.educationHistory?.length ?? 0) > 0) score += 10;
    if (publishedPapers > 0) score += 15;
    if (
      profile.linkedInstitutions?.some(
        (i: any) => i.requestStatus === "APPROVED",
      )
    )
      score += 10;
    if ((profile.careerRoadmap?.length ?? 0) > 0) score += 10;
    const links = profile.socialLinks as Record<string, string> | null;
    if (links && Object.values(links).some((v) => !!v)) score += 5;
    if ((profile.awardsHistory?.length ?? 0) > 0) score += 5;
    if ((profile.grants?.length ?? 0) > 0) score += 5;
    return Math.min(score, 100);
  }

  private computeAccountCompletion(profile: any): {
    percentage: number;
    items: ProfileCompletionItem[];
  } {
    const items: ProfileCompletionItem[] = [
      { label: "Profile Picture", completed: !!profile.profilePictureKey },
      { label: "Biography", completed: !!profile.biography },
      { label: "ORCID ID", completed: !!profile.orcid },
      { label: "Institutional Affiliation", completed: !!profile.affiliation },
      {
        label: "Education History",
        completed: (profile.educationHistory?.length ?? 0) > 0,
      },
      {
        label: "Social Links",
        completed: Object.values((profile.socialLinks as object) ?? {}).some(
          (v) => !!v,
        ),
      },
      {
        label: "Career Entry",
        completed: (profile.careerRoadmap?.length ?? 0) > 0,
      },
      {
        label: "Published Paper",
        completed: profile.papers?.some((p: any) => p.status === "PUBLISHED"),
      },
    ];
    const completed = items.filter((i) => i.completed).length;
    return {
      percentage: Math.round((completed / items.length) * 100),
      items,
    };
  }
}
