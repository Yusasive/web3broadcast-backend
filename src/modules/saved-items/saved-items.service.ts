import {
  Injectable,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { SavedItemType } from "@prisma/client";
import { SaveItemDto } from "./dto/saved-item.dto";
import { PaginationQueryDto } from "../../common/dto";

@Injectable()
export class SavedItemsService {
  constructor(private prisma: PrismaService) {}

  async save(userId: string, dto: SaveItemDto) {
    await this._verifyItemExists(dto.itemType, dto.itemId);

    const existing = await this.prisma.savedItem.findUnique({
      where: {
        userId_itemType_itemId: {
          userId,
          itemType: dto.itemType,
          itemId: dto.itemId,
        },
      },
    });
    if (existing) throw new ConflictException("Item already saved");

    return this.prisma.savedItem.create({
      data: { userId, itemType: dto.itemType, itemId: dto.itemId },
    });
  }

  async findAll(
    userId: string,
    query: PaginationQueryDto,
    itemType?: SavedItemType,
  ) {
    const where: any = { userId, ...(itemType ? { itemType } : {}) };

    const [items, total] = await Promise.all([
      this.prisma.savedItem.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.savedItem.count({ where }),
    ]);

    const hydrated = await this._hydrateItems(items);

    return {
      data: hydrated,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / (query.limit || 12)),
      },
    };
  }

  async remove(id: string, userId: string) {
    const item = await this.prisma.savedItem.findUnique({ where: { id } });
    if (!item || item.userId !== userId)
      throw new NotFoundException("Saved item not found");

    await this.prisma.savedItem.delete({ where: { id } });
    return { message: "Item removed from saved" };
  }

  async check(userId: string, itemType: SavedItemType, itemId: string) {
    const item = await this.prisma.savedItem.findUnique({
      where: {
        userId_itemType_itemId: { userId, itemType, itemId },
      },
    });
    return { isSaved: !!item, savedItemId: item?.id ?? null };
  }

  private async _verifyItemExists(type: SavedItemType, id: string) {
    let exists = false;
    if (type === SavedItemType.JOB) {
      exists = !!(await this.prisma.jobPost.findUnique({
        where: { id, deletedAt: null },
        select: { id: true },
      }));
    } else if (type === SavedItemType.AIRDROP) {
      exists = !!(await this.prisma.airdrop.findUnique({
        where: { id, deletedAt: null },
        select: { id: true },
      }));
    } else if (type === SavedItemType.RESEARCH) {
      exists = !!(await this.prisma.researchPaper.findUnique({
        where: { id, deletedAt: null },
        select: { id: true },
      }));
    } else if (type === SavedItemType.STARTUP) {
      exists = !!(await this.prisma.startupListing.findUnique({
        where: { id, deletedAt: null },
        select: { id: true },
      }));
    } else if (type === SavedItemType.CONTRIBUTOR) {
      exists = !!(await this.prisma.contributorProfile.findUnique({
        where: { id },
        select: { id: true },
      }));
    }
    if (!exists) throw new NotFoundException(`${type} not found`);
  }

  private async _hydrateItems(items: any[]) {
    const byType: Record<string, string[]> = {
      JOB: [],
      AIRDROP: [],
      RESEARCH: [],
      STARTUP: [],
      CONTRIBUTOR: [],
    };
    items.forEach((i) => byType[i.itemType]?.push(i.itemId));

    const [jobs, airdrops, papers, startups, contributors] = await Promise.all([
      byType.JOB.length
        ? this.prisma.jobPost.findMany({
            where: { id: { in: byType.JOB }, deletedAt: null },
            select: {
              id: true,
              title: true,
              company: true,
              slug: true,
              jobType: true,
              locationType: true,
            },
          })
        : [],
      byType.AIRDROP.length
        ? this.prisma.airdrop.findMany({
            where: { id: { in: byType.AIRDROP }, deletedAt: null },
            select: {
              id: true,
              title: true,
              type: true,
              slug: true,
              blockchain: true,
              endDate: true,
            },
          })
        : [],
      byType.RESEARCH.length
        ? this.prisma.researchPaper.findMany({
            where: { id: { in: byType.RESEARCH }, deletedAt: null },
            select: { id: true, title: true, abstract: true, keywords: true },
          })
        : [],
      byType.STARTUP.length
        ? this.prisma.startupListing.findMany({
            where: { id: { in: byType.STARTUP }, deletedAt: null },
            select: {
              id: true,
              name: true,
              slug: true,
              category: true,
              stage: true,
              shortDescription: true,
            },
          })
        : [],
      byType.CONTRIBUTOR.length
        ? this.prisma.contributorProfile.findMany({
            where: { id: { in: byType.CONTRIBUTOR } },
            select: {
              id: true,
              displayName: true,
              jobTitle: true,
              coreCategory: true,
              experienceLevel: true,
            },
          })
        : [],
    ]);

    const lookup: Record<string, any> = {};
    [
      ...(jobs as any[]),
      ...(airdrops as any[]),
      ...(papers as any[]),
      ...(startups as any[]),
      ...(contributors as any[]),
    ].forEach((r) => (lookup[r.id] = r));

    return items.map((item) => ({
      id: item.id,
      itemType: item.itemType,
      savedAt: item.createdAt,
      item: lookup[item.itemId] ?? null,
    }));
  }
}
