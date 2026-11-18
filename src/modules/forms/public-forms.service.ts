import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Form, FormDraft, Prisma } from "@prisma/client";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { verifyMessage } from "ethers";
import { RedisService } from "../../redis/redis.service";
import { StorageService } from "../storage/storage.service";
import { GovernancePowerService } from "./governance-power.service";
import {
  SaveDraftDto,
  SubmitDraftDto,
  UploadUrlDto,
  VerifyDraftWalletDto,
} from "./dto/forms.dto";
import { validateAnswers } from "./form-validation";
import { QuizParticipationService } from "./quiz-participation.service";

type Obj = Record<string, any>;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const TYPE_LABEL = {
  GENERAL: "General Form",
  QUIZ: "Quiz",
  GOVERNANCE: "Governance Proposal",
  BOUNTY: "Bounty / Task Submission",
} as const;
const VOTE_NOTE: Record<string, string> = {
  STAKED: "staked token balance",
  TOKEN_BALANCE: "token balance",
  NFT: "NFT holdings",
};

@Injectable()
export class PublicFormsService {
  constructor(
    private prisma: PrismaService,
    private quiz: QuizParticipationService,
    private storage: StorageService,
    private power: GovernancePowerService,
    private redis: RedisService,
  ) {}

  private async live(slug: string) {
    const f = await this.prisma.form.findFirst({
      where: { slug, deletedAt: null, type: { not: "QUIZ" } },
    });
    if (!f || f.status === "DRAFT")
      throw new NotFoundException("Form not found");
    return f;
  }

  private fields(f: Form): Obj[] {
    return (f.fields as Obj[]) ?? [];
  }

  /** The governance vote is its own question; other types render their fields. */
  private publicFields(f: Form) {
    return this.fields(f).map((q) => ({
      id: q.id,
      type: q.type,
      label: q.label,
      required: !!q.required,
      options: q.type === "true_false" ? ["True", "False"] : (q.options ?? []),
      max: q.max ?? null,
    }));
  }

  private minutes(f: Form) {
    const n = this.fields(f).length + (f.type === "GOVERNANCE" ? 1 : 0);
    return n <= 6 ? "Under 2 minutes" : `About ${Math.ceil(n / 3)} minutes`;
  }

  async landing(slug: string, authHeader?: string) {
    const f = await this.live(slug);
    const s = (f.settings as Obj) ?? {};
    const av = this.quiz.availability(f);
    const userId = this.quiz.bearerUser(authHeader);
    const [count, mine, user] = await Promise.all([
      this.prisma.formResponse.count({ where: { formId: f.id } }),
      userId
        ? this.prisma.formResponse.findFirst({
            where: { formId: f.id, userId },
            select: { createdAt: true, answers: true },
          })
        : null,
      userId
        ? this.prisma.user.findUnique({
            where: { id: userId },
            select: {
              email: true,
              walletConnections: {
                orderBy: [{ isPrimary: "desc" }],
                select: { walletAddress: true },
              },
            },
          })
        : null,
    ]);
    const options: string[] = f.type === "GOVERNANCE" ? (s.options ?? []) : [];
    return {
      id: f.id,
      slug: f.slug,
      type: f.type,
      typeLabel: TYPE_LABEL[f.type],
      title: f.title,
      description: f.description,
      bannerKey: f.bannerKey,
      open: av.open,
      closedReason: av.reason,
      full: f.maxParticipants ? count >= f.maxParticipants : false,
      fieldCount: this.fields(f).length + (f.type === "GOVERNANCE" ? 1 : 0),
      estimate: this.minutes(f),
      autosaveNote:
        "Your answers are saved as you type, even if you're not signed in yet.",
      submitLabel:
        f.type === "GOVERNANCE"
          ? "Submit vote"
          : f.type === "BOUNTY"
            ? "Submit report"
            : "Submit",
      signupNote: "You'll be asked to sign up before this is recorded",
      fields: this.publicFields(f),
      governance:
        f.type === "GOVERNANCE"
          ? {
              options,
              quorumPct: s.quorumPct ?? null,
              votingPowerSource: s.votingPowerSource ?? null,
              weighted: !!this.power.token(s),
              requiresWalletSignature: !!this.power.token(s),
              weightNote: `Your voting weight is calculated from your ${VOTE_NOTE[s.votingPowerSource] ?? "token balance"}.`,
            }
          : null,
      bounty:
        f.type === "BOUNTY" ? { severityTiers: s.severityTiers ?? [] } : null,
      socialTasks: (f.socialTasks as Obj | null)?.enabled
        ? f.socialTasks
        : null,
      me: user
        ? {
            email: user.email,
            wallets: user.walletConnections.map((w) => w.walletAddress),
            alreadySubmitted: !!mine,
            previousAnswers: mine?.answers ?? null,
          }
        : null,
    };
  }

  // ─── drafts (autosave before sign-in) ────────────────────────────────────────

  private async draft(id: string, token: string | undefined) {
    const [d0, secret] = (token ?? "").split(".");
    const d = await this.prisma.formDraft.findUnique({
      where: { id },
      include: { form: true },
    });
    if (!d || d0 !== id || !secret)
      throw new UnauthorizedException("Invalid draft token");
    const x = Buffer.from(sha(secret)),
      y = Buffer.from(d.tokenHash);
    if (x.length !== y.length || !timingSafeEqual(x, y))
      throw new UnauthorizedException("Invalid draft token");
    return d;
  }

  async createDraft(slug: string, ip: string | undefined) {
    const f = await this.live(slug);
    const secret = randomBytes(24).toString("hex");
    const d = await this.prisma.formDraft.create({
      data: {
        formId: f.id,
        ipHash: ip ? sha(ip) : null,
        tokenHash: sha(secret),
      },
    });
    return { draftToken: `${d.id}.${secret}`, draftId: d.id };
  }

  async getDraft(id: string, token: string | undefined) {
    const d = await this.draft(id, token);
    return { draftId: d.id, answers: d.answers, submitted: !!d.submittedAt };
  }

  async saveDraft(id: string, token: string | undefined, dto: SaveDraftDto) {
    const d = await this.draft(id, token);
    if (d.submittedAt) throw new ConflictException("Already submitted");
    // Drafts are lenient: keep only known fields, validate formats but don't require anything yet.
    const fields = this.fields(d.form);
    const known = [
      ...fields.map((x) => x.id),
      ...(d.form.type === "GOVERNANCE" ? ["vote"] : []),
    ];
    const merged: Obj = { ...(d.answers as Obj) };
    for (const [k, v] of Object.entries(dto.answers)) {
      if (!known.includes(k)) continue;
      if (v === null || v === "") delete merged[k];
      else merged[k] = v;
    }
    await this.prisma.formDraft.update({
      where: { id },
      data: { answers: merged as Prisma.InputJsonValue },
    });
    return { saved: true };
  }

  async uploadUrl(
    id: string,
    token: string | undefined,
    dto: UploadUrlDto,
  ): Promise<{
    uploadUrl: string;
    fields: Record<string, string>;
    key: string;
    expiresIn: number;
  }> {
    const d = await this.draft(id, token);
    const r = await this.storage.getPresignedUploadUrl(
      `form-submissions/${d.formId}`,
      dto.filename,
      dto.contentType,
      10,
    );
    return {
      uploadUrl: r.uploadUrl,
      fields: r.fields,
      key: r.key,
      expiresIn: r.expiresIn,
    };
  }

  // ─── voting-power wallet verification (weighted proposals) ───────────────────

  private govMsg(title: string, wallet: string, nonce: string) {
    return `Verify this wallet to cast your vote on Web3Broadcast.\n\nProposal: ${title}\nWallet: ${wallet}\nNonce: ${nonce}`;
  }

  async govNonce(id: string, token: string | undefined, wallet: string) {
    const d = await this.draft(id, token);
    if (
      d.form.type !== "GOVERNANCE" ||
      !this.power.token((d.form.settings as Obj) ?? {})
    )
      throw new BadRequestException(
        "This proposal doesn't need wallet verification",
      );
    if (!/^0x[0-9a-fA-F]{40}$/.test(wallet))
      throw new BadRequestException(
        "Weighted voting needs an EVM wallet address",
      );
    const w = wallet.toLowerCase();
    const nonce = randomBytes(16).toString("hex");
    await this.redis.set(
      `gov-nonce:${id}`,
      JSON.stringify({ nonce, w }),
      10 * 60,
    );
    return { message: this.govMsg(d.form.title, w, nonce) };
  }

  async govVerify(
    id: string,
    token: string | undefined,
    dto: VerifyDraftWalletDto,
  ) {
    const d = await this.draft(id, token);
    const raw = await this.redis.get(`gov-nonce:${id}`);
    if (!raw)
      throw new BadRequestException(
        "No pending verification — request a nonce first",
      );
    const { nonce, w } = JSON.parse(raw) as { nonce: string; w: string };
    let ok = false;
    try {
      ok =
        verifyMessage(
          this.govMsg(d.form.title, w, nonce),
          dto.signature,
        ).toLowerCase() === w;
    } catch {
      ok = false;
    }
    if (!ok)
      throw new BadRequestException(
        "Signature does not match the wallet address",
      );
    await this.redis.del(`gov-nonce:${id}`);
    await this.redis.set(`gov-ok:${id}`, w, 60 * 60);
    // Preview the weight so the voter sees it before submitting.
    const preview = await this.power
      .weight((d.form.settings as Obj) ?? {}, w)
      .catch(() => null);
    return {
      verified: true,
      walletAddress: w,
      votingWeight: preview?.weight ?? null,
    };
  }

  // ─── submit ──────────────────────────────────────────────────────────────────

  async submit(
    id: string,
    token: string | undefined,
    dto: SubmitDraftDto,
    authHeader?: string,
  ) {
    const d = await this.draft(id, token);
    const f = d.form;
    if (d.submittedAt) return this.done(f, d);
    if (f.status !== "LIVE") throw new GoneException("This form is closed");
    const av = this.quiz.availability(f);
    if (!av.open) throw new GoneException(av.reason!);
    if (
      f.maxParticipants &&
      (await this.prisma.formResponse.count({ where: { formId: f.id } })) >=
        f.maxParticipants
    )
      throw new ConflictException(
        "This form has reached its participant limit",
      );

    const raw: Obj = { ...(d.answers as Obj), ...(dto.answers ?? {}) };
    if (dto.vote) raw.vote = dto.vote;
    const { errors, clean } = validateAnswers(this.fields(f), raw, true);
    const s = (f.settings as Obj) ?? {};
    let vote: string | null = null;
    if (f.type === "GOVERNANCE") {
      vote = String(raw.vote ?? "").trim();
      if (!vote) errors.vote = "Choose an option";
      else if (!(s.options ?? []).includes(vote))
        errors.vote = "Pick one of the options";
    }
    if (Object.keys(errors).length)
      throw new BadRequestException({
        message: "Please fix the highlighted fields",
        errors,
      });

    // Signed in → direct; guest → "sign up before this is recorded".
    let userId = this.quiz.bearerUser(authHeader);
    if (!userId) {
      if (!dto.account)
        throw new BadRequestException("Sign up to record your submission");
      userId = await this.quiz.createAccount(dto.account);
    }
    const walletField = this.fields(f).find((q) => q.type === "wallet");
    let wallet =
      (walletField ? (clean[walletField.id] as string) : null) ?? null;
    if (!wallet)
      wallet =
        (
          await this.prisma.walletConnection.findFirst({
            where: { userId },
            orderBy: { isPrimary: "desc" },
            select: { walletAddress: true },
          })
        )?.walletAddress ?? null;
    if (f.type === "GOVERNANCE" && !wallet)
      throw new BadRequestException({
        message: "A wallet is required to vote",
        errors: { wallet: "Connect a wallet or add a wallet field" },
      });

    // Weighted proposals: the wallet must be signature-verified and hold voting power at the snapshot.
    let weight: string | null = null;
    if (f.type === "GOVERNANCE" && this.power.token(s)) {
      const okW = await this.redis.get(`gov-ok:${d.id}`);
      if (!wallet || okW !== wallet.toLowerCase())
        throw new BadRequestException({
          message: "Verify your wallet to vote",
          errors: { wallet: "Sign the message to prove you own this wallet" },
        });
      weight = (await this.power.weight(s, wallet)).weight;
      if (!(Number(weight) > 0))
        throw new BadRequestException({
          message: "This wallet had no voting power at the snapshot",
          errors: { wallet: "No voting power" },
        });
    }
    // One response per account (and per wallet for votes/bounties).
    const dup = await this.prisma.formResponse.findFirst({
      where: {
        formId: f.id,
        OR: [
          { userId },
          ...(wallet && f.type !== "GENERAL"
            ? [{ walletAddress: wallet }]
            : []),
        ],
      },
      select: { id: true },
    });
    if (dup)
      throw new ConflictException(
        f.type === "GOVERNANCE"
          ? "This account or wallet has already voted"
          : "You have already submitted this form",
      );

    const flags: string[] = [];
    if (
      ((f.protection as Obj) ?? {}).duplicateIp &&
      d.ipHash &&
      (await this.prisma.formDraft.findFirst({
        where: {
          formId: f.id,
          ipHash: d.ipHash,
          submittedAt: { not: null },
          id: { not: d.id },
        },
        select: { id: true },
      }))
    )
      flags.push("DUPLICATE_IP");
    const country =
      (
        await this.prisma.userProfile.findUnique({
          where: { userId },
          select: { country: true },
        })
      )?.country ??
      dto.account?.country ??
      null;
    const answers: Obj = { ...clean, ...(vote ? { vote } : {}) };
    const resp = await this.prisma.$transaction(async (tx) => {
      const r = await tx.formResponse.create({
        data: {
          formId: f.id,
          userId,
          walletAddress: wallet,
          answers: answers as Prisma.InputJsonValue,
          flags,
          country,
          timeSpentSec: Math.max(
            1,
            Math.round((Date.now() - d.createdAt.getTime()) / 1000),
          ),
          status: f.type === "BOUNTY" ? "PENDING" : "COMPLETED",
          payoutStatus: f.type === "BOUNTY" ? "UNDER_REVIEW" : null,
          votingWeight: weight,
        },
      });
      await tx.formDraft.update({
        where: { id: d.id },
        data: {
          submittedAt: new Date(),
          responseId: r.id,
          answers: answers as Prisma.InputJsonValue,
        },
      });
      return r;
    });
    return this.done(f, { ...d, responseId: resp.id });
  }

  private done(f: Form, d: Pick<FormDraft, "responseId">) {
    return {
      submitted: true,
      responseId: d.responseId,
      message:
        f.type === "GOVERNANCE"
          ? "Your vote has been recorded."
          : f.type === "BOUNTY"
            ? "Report received. The team will review it and get back to you."
            : "Thanks — your response has been recorded.",
      weightPending: false,
      votingWeight: undefined as string | undefined,
    };
  }
}
