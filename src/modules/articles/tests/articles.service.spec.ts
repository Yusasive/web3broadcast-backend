import { Test, TestingModule } from "@nestjs/testing";
import { ArticlesService } from "../articles.service";
import { PrismaService } from "../../../prisma/prisma.service";
import { RedisService } from "../../../redis/redis.service";
import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";

const mockPrisma: any = {
  user: { findUnique: jest.fn() },
  article: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  articleCategory: { findUnique: jest.fn(), findMany: jest.fn() },
  articleLike: { findUnique: jest.fn(), delete: jest.fn(), create: jest.fn() },
  articleView: { create: jest.fn() },
  articleComment: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
  $transaction: jest.fn((ops) =>
    Array.isArray(ops) ? Promise.all(ops) : ops(mockPrisma),
  ),
};

const mockRedis = {
  getJson: jest.fn(),
  setJson: jest.fn(),
  del: jest.fn(),
  delPattern: jest.fn(),
  get: jest.fn(),
  set: jest.fn(),
};

describe("ArticlesService", () => {
  let service: ArticlesService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ArticlesService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RedisService, useValue: mockRedis },
      ],
    }).compile();
    service = module.get<ArticlesService>(ArticlesService);
  });

  // ── create ────────────────────────────────────────────────────

  describe("create", () => {
    it("throws NotFoundException when user not found", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      await expect(
        service.create("u1", { title: "T", content: "C" } as any),
      ).rejects.toThrow(NotFoundException);
    });

    it("throws ForbiddenException for INDIVIDUAL role", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: "INDIVIDUAL" });
      await expect(
        service.create("u1", { title: "T", content: "C" } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it("throws BadRequestException for invalid categoryId", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: "ADMIN" });
      mockPrisma.articleCategory.findUnique.mockResolvedValue(null);
      await expect(
        service.create("u1", {
          title: "T",
          content: "C",
          categoryId: "bad-id",
        } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it("creates article and invalidates list cache", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: "ADMIN" });
      mockPrisma.article.findUnique.mockResolvedValue(null); // slug check
      mockPrisma.article.create.mockResolvedValue({ id: "a1", title: "T" });
      const result = await service.create("u1", {
        title: "T",
        content: "C",
      } as any);
      expect(result.id).toBe("a1");
      expect(mockRedis.delPattern).toHaveBeenCalledWith("articles:list:*");
    });

    it("retries with timestamp suffix on P2002 slug collision", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: "ADMIN" });
      mockPrisma.article.findUnique.mockResolvedValue(null);
      mockPrisma.article.create
        .mockRejectedValueOnce({ code: "P2002" })
        .mockResolvedValueOnce({ id: "a2", title: "T" });
      const result = await service.create("u1", {
        title: "T",
        content: "C",
      } as any);
      expect(result.id).toBe("a2");
    });
  });

  // ── findAll ───────────────────────────────────────────────────

  describe("findAll", () => {
    it("returns cached result when available", async () => {
      const cached = { data: [], meta: {} };
      mockRedis.getJson.mockResolvedValue(cached);
      const result = await service.findAll({ page: 1, limit: 10 } as any);
      expect(result).toBe(cached);
      expect(mockPrisma.article.findMany).not.toHaveBeenCalled();
    });

    it("uses public cache key for unauthenticated requests", async () => {
      mockRedis.getJson.mockResolvedValue(null);
      mockPrisma.article.findMany.mockResolvedValue([]);
      mockPrisma.article.count.mockResolvedValue(0);
      await service.findAll({ page: 1, limit: 10 } as any);
      expect(mockRedis.setJson).toHaveBeenCalledWith(
        expect.stringContaining("public"),
        expect.anything(),
        60,
      );
    });

    it("uses role-specific cache key for admin", async () => {
      mockRedis.getJson.mockResolvedValue(null);
      mockPrisma.article.findMany.mockResolvedValue([]);
      mockPrisma.article.count.mockResolvedValue(0);
      await service.findAll({ page: 1, limit: 10 } as any, "ADMIN");
      expect(mockRedis.setJson).toHaveBeenCalledWith(
        expect.stringContaining("ADMIN"),
        expect.anything(),
        60,
      );
    });
  });

  // ── toggleLike ────────────────────────────────────────────────

  describe("toggleLike", () => {
    it("throws NotFoundException for missing article", async () => {
      mockPrisma.article.findUnique.mockResolvedValue(null);
      await expect(service.toggleLike("a1", "u1")).rejects.toThrow(
        NotFoundException,
      );
    });

    it("removes like and decrements counter when already liked", async () => {
      mockPrisma.article.findUnique.mockResolvedValue({ id: "a1" });
      mockPrisma.articleLike.findUnique.mockResolvedValue({ id: "l1" });
      mockPrisma.articleLike.delete.mockResolvedValue({});
      mockPrisma.article.update.mockResolvedValue({});
      const result = await service.toggleLike("a1", "u1");
      expect(result.liked).toBe(false);
    });

    it("adds like and increments counter when not liked", async () => {
      mockPrisma.article.findUnique.mockResolvedValue({ id: "a1" });
      mockPrisma.articleLike.findUnique.mockResolvedValue(null);
      mockPrisma.articleLike.create.mockResolvedValue({});
      mockPrisma.article.update.mockResolvedValue({});
      const result = await service.toggleLike("a1", "u1");
      expect(result.liked).toBe(true);
    });
  });

  // ── incrementView ─────────────────────────────────────────────

  describe("incrementView", () => {
    it("throws NotFoundException for missing article", async () => {
      mockPrisma.article.findUnique.mockResolvedValue(null);
      await expect(service.incrementView("a1", "1.2.3.4")).rejects.toThrow(
        NotFoundException,
      );
    });

    it("skips DB write when Redis dedupe key exists", async () => {
      mockPrisma.article.findUnique.mockResolvedValue({
        id: "a1",
        viewCount: 5,
      });
      mockRedis.get.mockResolvedValue("1");
      const result = await service.incrementView("a1", "1.2.3.4");
      expect(result.viewCount).toBe(5);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it("increments view and sets Redis key on first view", async () => {
      mockPrisma.article.findUnique.mockResolvedValue({
        id: "a1",
        viewCount: 5,
      });
      mockRedis.get.mockResolvedValue(null);
      mockPrisma.articleView.create.mockResolvedValue({});
      mockPrisma.article.update.mockResolvedValue({});
      const result = await service.incrementView("a1", "1.2.3.4");
      expect(result.viewCount).toBe(6);
      expect(mockRedis.set).toHaveBeenCalledWith("view:a1:1.2.3.4", "1", 3600);
    });
  });

  // ── createComment ─────────────────────────────────────────────

  describe("createComment", () => {
    it("throws ForbiddenException when comments are disabled", async () => {
      mockPrisma.article.findUnique.mockResolvedValue({
        id: "a1",
        commentsEnabled: false,
      });
      await expect(service.createComment("a1", "u1", "body")).rejects.toThrow(
        ForbiddenException,
      );
    });

    it("creates comment when comments are enabled", async () => {
      mockPrisma.article.findUnique.mockResolvedValue({
        id: "a1",
        commentsEnabled: true,
      });
      mockPrisma.articleComment.create.mockResolvedValue({
        id: "c1",
        body: "body",
      });
      const result = await service.createComment("a1", "u1", "body");
      expect(result.id).toBe("c1");
    });
  });

  // ── remove ────────────────────────────────────────────────────

  describe("remove", () => {
    it("throws ForbiddenException when non-owner non-admin tries to delete", async () => {
      mockPrisma.article.findUnique.mockResolvedValue({
        id: "a1",
        authorId: "other",
        deletedAt: null,
      });
      await expect(service.remove("a1", "u1", "INDIVIDUAL")).rejects.toThrow(
        ForbiddenException,
      );
    });

    it("allows admin to delete any article", async () => {
      mockPrisma.article.findUnique.mockResolvedValue({
        id: "a1",
        authorId: "other",
        deletedAt: null,
      });
      mockPrisma.article.update.mockResolvedValue({});
      const result = await service.remove("a1", "u1", "ADMIN");
      expect(result.message).toContain("deleted");
    });
  });
});
