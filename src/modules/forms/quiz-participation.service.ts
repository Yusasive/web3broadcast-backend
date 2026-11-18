import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Form, FormAttempt, Prisma } from "@prisma/client";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { verifyMessage } from "ethers";
import { AuthService } from "../auth/auth.service";
import { RedisService } from "../../redis/redis.service";
import {
  isSolanaAddress,
  verifySolanaSignature,
} from "../individual-settings/solana.util";
import { validateAddress } from "../multi-token-sender/sender-addresses";
import {
  AccountDto,
  SaveAnswerDto,
  StartAttemptDto,
  SubmitAttemptDto,
} from "./dto/forms.dto";
import { answered, sameAnswer } from "./form-responses.service";

type Obj = Record<string, any>;
const GRACE_MS = 15_000;
const TAB_LIMIT = 3;
const SOCIAL_LABEL: Record<string, { title: string; verb: string }> = {
  twitter: { title: "Twitter / X", verb: "Follow" },
  telegram: { title: "Telegram", verb: "Join" },
  linkedin: { title: "LinkedIn", verb: "Follow" },
  discord: { title: "Discord", verb: "Join" },
};
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const anyWallet = (a: string) =>
  validateAddress("ETH", a) ??
  validateAddress("SOLANA", a) ??
  validateAddress("TRON", a) ??
  validateAddress("TON", a);
const num = (n: number) => n.toLocaleString("en-US");

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomBytes(4).readUInt32BE() % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

@Injectable()
export class QuizParticipationService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private jwt: JwtService,
    private config: ConfigService,
    private redis: RedisService,
  ) {}

  // ─── helpers ─────────────────────────────────────────────────────────────────

  private async liveQuiz(slug: string) {
    const f = await this.prisma.form.findFirst({
      where: { slug, type: "QUIZ", deletedAt: null },
    });
    if (!f || f.status === "DRAFT")
      throw new NotFoundException("Quiz not found");
    return f;
  }

  availability(f: Form): { open: boolean; reason: string | null } {
    const now = Date.now();
    if (f.status === "ENDED" || (f.endAt && f.endAt.getTime() <= now))
      return { open: false, reason: "This quiz has ended" };
    if (f.startAt && f.startAt.getTime() > now)
      return {
        open: false,
        reason: `This quiz opens on ${f.startAt.toISOString()}`,
      };
    return { open: true, reason: null };
  }

  private questions(f: Form) {
    return ((f.fields as Obj[]) ?? []).map((q) => ({
      id: q.id as string,
      type: q.type as string,
      label: q.label as string,
      options:
        q.type === "true_false"
          ? ["True", "False"]
          : ((q.options as string[]) ?? []),
      points: Number(q.points ?? 10),
      correct: q.correct,
    }));
  }

  private tasks(f: Form) {
    const s = f.socialTasks as Obj | null;
    if (!s?.enabled) return [];
    return (["twitter", "telegram", "linkedin", "discord"] as const)
      .filter((k) => String(s[k] ?? "").trim())
      .map((k) => ({
        platform: k,
        title: SOCIAL_LABEL[k].title,
        url: String(s[k]).trim(),
        action: `${SOCIAL_LABEL[k].verb} ${String(s[k])
          .replace(/^https?:\/\/(www\.)?/, "")
          .replace(/\/$/, "")}`,
      }));
  }

  /** Context for a signed-in visitor: prefill values and whether they already took this quiz. */
  private async me(authHeader: string | undefined, formId: string) {
    const userId = this.bearerUser(authHeader);
    if (!userId) return null;
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        walletConnections: {
          orderBy: [{ isPrimary: "desc" }, { connectedAt: "desc" }],
          select: { walletAddress: true, isPrimary: true },
        },
      },
    });
    if (!u) return null;
    const [byUser, byEmail] = await Promise.all([
      this.prisma.formResponse.findFirst({
        where: { formId, userId },
        select: { score: true, status: true, createdAt: true },
      }),
      this.prisma.formAttempt.findFirst({
        where: { formId, email: u.email.toLowerCase() },
        select: { submittedAt: true },
      }),
    ]);
    const taken = !!(byUser || byEmail);
    return {
      email: u.email,
      wallets: u.walletConnections.map((w) => ({
        address: w.walletAddress,
        primary: w.isPrimary,
      })),
      alreadyTaken: taken,
      result: byUser
        ? {
            score: byUser.score,
            passed: byUser.status === "COMPLETED",
            submittedAt: byUser.createdAt,
          }
        : null,
      inProgress: taken && !byUser,
    };
  }

  // ─── landing ─────────────────────────────────────────────────────────────────

  async landing(slug: string, authHeader?: string) {
    const f = await this.liveQuiz(slug);
    const qs = this.questions(f);
    const s = (f.settings as Obj) ?? {};
    const reward = f.reward as Obj | null;
    const prot = (f.protection as Obj) ?? {};
    const pass = Number(s.passingScore ?? 60);
    const pts = qs[0]?.points ?? 10;
    const joined = await this.prisma.formAttempt.count({
      where: { formId: f.id },
    });
    const av = this.availability(f);
    const timer = f.timerMinutes;
    const me = await this.me(authHeader, f.id);
    const rules = [
      timer
        ? {
            icon: "timer",
            text: `The timer starts immediately when you click Begin. You have ${timer} minutes total — the clock does not pause.`,
          }
        : null,
      s.randomize
        ? {
            icon: "shuffle",
            text: "Questions are shuffled — each participant sees a different order to prevent copying.",
          }
        : null,
      s.tabSwitchMonitoring
        ? {
            icon: "tab",
            text: `Switching tabs is monitored. Three tab-switches will auto-submit your quiz.`,
          }
        : null,
      {
        icon: "trophy",
        text: `Scoring: ${pts} pts per correct answer.${timer ? " Faster completion earns a speed bonus on ties." : ""}`,
      },
      {
        icon: "device",
        text: `One attempt per wallet.${prot.duplicateIp || prot.deviceFingerprint ? " Duplicate IP or device submissions are flagged and may be excluded from rewards." : ""}${reward?.enabled ? " Winners confirm their wallet with a signature before rewards are released." : ""}`,
      },
    ].filter(Boolean);
    return {
      id: f.id,
      slug: f.slug,
      title: f.title,
      description: f.description,
      bannerKey: f.bannerKey,
      typeLabel: "Quiz",
      open: av.open,
      closedReason: av.reason,
      subtitle: `Quiz${f.endAt ? ` · Open until ${f.endAt.toISOString().slice(0, 10)}` : ""}`,
      facts: [
        {
          key: "questions",
          label: "Questions",
          value: qs.length,
          note: s.randomize ? "Randomised order" : "Fixed order",
        },
        {
          key: "time",
          label: "Time limit",
          value: timer ? `${timer} min` : "No limit",
          note: timer ? "Auto-submits" : null,
        },
        {
          key: "pass",
          label: "Pass score",
          value: `${pass}%`,
          note: "Min to qualify",
        },
        reward?.enabled
          ? {
              key: "reward",
              label: "Total reward pool",
              value: String(reward.pool ?? ""),
              note: `${String(reward.type ?? "TOKEN")
                .replace(/^\w/, (c) => c)
                .toLowerCase()
                .replace(/^./, (c) => c.toUpperCase())} Reward`,
            }
          : null,
      ].filter(Boolean),
      rules,
      socialTasks: this.tasks(f),
      requiresWallet: true,
      participants: joined,
      joinText: `Join ${num(joined)} others already competing`,
      full: f.maxParticipants ? joined >= f.maxParticipants : false,
      /** Signed-in visitors: prefill for "Enter your details" and the already-taken state. Null for guests. */
      me,
    };
  }

  // ─── start ───────────────────────────────────────────────────────────────────

  async start(
    slug: string,
    dto: StartAttemptDto,
    ip: string | undefined,
    authHeader?: string,
  ) {
    const f = await this.liveQuiz(slug);
    const av = this.availability(f);
    if (!av.open) throw new GoneException(av.reason!);
    // Signed-in users take the quiz as their account; guests supply an email.
    const uid = this.bearerUser(authHeader);
    const acct = uid
      ? await this.prisma.user.findUnique({
          where: { id: uid },
          select: { email: true },
        })
      : null;
    if (!acct && !dto.email)
      throw new BadRequestException("Enter your email address");
    const email = (acct?.email ?? dto.email!).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new BadRequestException("Enter a valid email address");
    const wallet = anyWallet(dto.walletAddress);
    if (!wallet) throw new BadRequestException("Enter a valid wallet address");

    const dup = await this.prisma.formAttempt.findUnique({
      where: { formId_walletAddress: { formId: f.id, walletAddress: wallet } },
    });
    if (dup)
      throw new ConflictException("This wallet has already taken the quiz");
    const emailUsed = await this.prisma.formAttempt.findFirst({
      where: { formId: f.id, email },
      select: { id: true },
    });
    if (emailUsed)
      throw new ConflictException("This email has already taken the quiz");
    if (
      f.maxParticipants &&
      (await this.prisma.formAttempt.count({ where: { formId: f.id } })) >=
        f.maxParticipants
    ) {
      throw new ConflictException(
        "This quiz has reached its participant limit",
      );
    }

    // A wallet already connected (and signature-verified) on the signed-in account needs no further proof.
    const connected = uid
      ? await this.prisma.walletConnection.findMany({
          where: { userId: uid },
          select: { walletAddress: true },
        })
      : [];
    const walletVerified = connected.some(
      (w) => (anyWallet(w.walletAddress) ?? w.walletAddress) === wallet,
    );
    const prot = (f.protection as Obj) ?? {};
    const ipHash = ip ? sha(ip) : null;
    const deviceHash = dto.deviceId ? sha(dto.deviceId) : null;
    const flags: string[] = [];
    if (
      prot.duplicateIp &&
      ipHash &&
      (await this.prisma.formAttempt.findFirst({
        where: { formId: f.id, ipHash },
        select: { id: true },
      }))
    )
      flags.push("DUPLICATE_IP");
    if (
      prot.deviceFingerprint &&
      deviceHash &&
      (await this.prisma.formAttempt.findFirst({
        where: { formId: f.id, deviceHash },
        select: { id: true },
      }))
    )
      flags.push("DEVICE_MATCH");

    const qs = this.questions(f);
    const s = (f.settings as Obj) ?? {};
    const order = (s.randomize ? shuffle(qs) : qs).map((q) => q.id);
    const secret = randomBytes(24).toString("hex");
    const now = new Date();
    const attempt = await this.prisma.formAttempt.create({
      data: {
        formId: f.id,
        email,
        walletAddress: wallet,
        ipHash,
        deviceHash,
        flags,
        startedAt: now,
        deadlineAt: f.timerMinutes
          ? new Date(now.getTime() + f.timerMinutes * 60_000)
          : null,
        order,
        tokenHash: sha(secret),
        walletVerified,
      },
    });
    return {
      attemptToken: `${attempt.id}.${secret}`,
      ...(await this.state(f, attempt)),
    };
  }

  // ─── attempt access ──────────────────────────────────────────────────────────

  private async open(id: string, token: string | undefined) {
    const secret = (token ?? "").split(".")[1] ?? "";
    const a = await this.prisma.formAttempt.findUnique({
      where: { id },
      include: { form: true },
    });
    const ok =
      a &&
      secret.length > 0 &&
      (token ?? "").split(".")[0] === id &&
      (() => {
        const x = Buffer.from(sha(secret)),
          y = Buffer.from(a.tokenHash);
        return x.length === y.length && timingSafeEqual(x, y);
      })();
    if (!a || !ok) throw new UnauthorizedException("Invalid attempt token");
    return a;
  }

  private async state(f: Form, a: FormAttempt) {
    const qs = this.questions(f);
    const byId = new Map(qs.map((q) => [q.id, q]));
    const answers = (a.answers as Obj) ?? {};
    const order = (a.order as string[]).filter((id) => byId.has(id));
    return {
      attemptId: a.id,
      title: f.title,
      submitted: !!a.submittedAt,
      walletAddress: a.walletAddress,
      walletVerified: a.walletVerified,
      startedAt: a.startedAt,
      deadlineAt: a.deadlineAt,
      secondsLeft: a.deadlineAt
        ? Math.max(0, Math.round((a.deadlineAt.getTime() - Date.now()) / 1000))
        : null,
      socialTasks: this.tasks(f).map((t) => ({
        ...t,
        done: !!(a.social as Obj)[t.platform],
      })),
      tabMonitoring: !!((f.settings as Obj) ?? {}).tabSwitchMonitoring,
      tabSwitches: a.tabSwitches,
      // Correct answers are never sent to the participant.
      questions: order.map((id, i) => {
        const q = byId.get(id)!;
        return {
          id,
          number: i + 1,
          type: q.type,
          typeLabel:
            q.type === "true_false"
              ? "True / False"
              : q.type === "checkbox"
                ? "Multiple Select"
                : "Multiple Choice",
          label: q.label,
          options: q.options,
          points: q.points,
          answer: answers[id] ?? null,
          answered: answered(answers[id]),
        };
      }),
      progress: {
        total: order.length,
        answered: order.filter((id) => answered(answers[id])).length,
      },
    };
  }

  async get(id: string, token: string | undefined) {
    const a = await this.open(id, token);
    return this.state(a.form, a);
  }

  async social(id: string, token: string | undefined, platform: string) {
    const a = await this.open(id, token);
    if (!this.tasks(a.form).some((t) => t.platform === platform))
      throw new BadRequestException("This quiz has no such social task");
    // We cannot verify a follow without the platform's OAuth, so completion is self-reported.
    await this.prisma.formAttempt.update({
      where: { id },
      data: { social: { ...(a.social as Obj), [platform]: true } },
    });
    return this.get(id, token);
  }

  async saveAnswer(id: string, token: string | undefined, dto: SaveAnswerDto) {
    const a = await this.open(id, token);
    if (a.submittedAt)
      throw new ConflictException("This attempt is already submitted");
    if (a.deadlineAt && Date.now() > a.deadlineAt.getTime() + GRACE_MS)
      throw new GoneException("Time is up");
    const q = this.questions(a.form).find((x) => x.id === dto.questionId);
    if (!q) throw new BadRequestException("Unknown question");
    const v = dto.answer;
    if (
      answered(v) &&
      q.options.length &&
      !(Array.isArray(v) ? v : [v]).every((x) => q.options.includes(String(x)))
    )
      throw new BadRequestException("Answer is not one of the options");
    const answers = { ...(a.answers as Obj) };
    if (answered(v)) answers[dto.questionId] = v;
    else delete answers[dto.questionId];
    await this.prisma.formAttempt.update({
      where: { id },
      data: { answers: answers as Prisma.InputJsonValue },
    });
    return { saved: true, answered: Object.keys(answers).length };
  }

  /** Tab-switch report. At the limit the attempt is finalised for the participant (account can be attached after). */
  async tabSwitch(id: string, token: string | undefined) {
    const a = await this.open(id, token);
    if (a.submittedAt)
      return { tabSwitches: a.tabSwitches, autoSubmitted: true };
    if (!((a.form.settings as Obj) ?? {}).tabSwitchMonitoring)
      return { tabSwitches: a.tabSwitches, autoSubmitted: false };
    const u = await this.prisma.formAttempt.update({
      where: { id },
      data: { tabSwitches: { increment: 1 } },
    });
    if (u.tabSwitches >= TAB_LIMIT) {
      const result = await this.finalize({ ...a, ...u }, null, {});
      return { tabSwitches: u.tabSwitches, autoSubmitted: true, result };
    }
    return {
      tabSwitches: u.tabSwitches,
      autoSubmitted: false,
      remaining: TAB_LIMIT - u.tabSwitches,
    };
  }

  // ─── wallet verification (needed to receive a reward) ────────────────────────

  private nonceKey(id: string) {
    return `quiz-wallet-nonce:${id}`;
  }
  private walletMessage(title: string, wallet: string, nonce: string) {
    return `Verify this wallet to claim your quiz reward on Web3Broadcast.\n\nQuiz: ${title}\nWallet: ${wallet}\nNonce: ${nonce}`;
  }

  async walletNonce(id: string, token: string | undefined) {
    const a = await this.open(id, token);
    if (a.walletVerified) return { verified: true };
    const evm = /^0x/i.test(a.walletAddress);
    if (!evm && !isSolanaAddress(a.walletAddress))
      throw new BadRequestException(
        "Signature verification supports EVM and Solana wallets only — contact the quiz owner",
      );
    const nonce = randomBytes(16).toString("hex");
    await this.redis.set(this.nonceKey(id), nonce, 10 * 60);
    return {
      verified: false,
      message: this.walletMessage(a.form.title, a.walletAddress, nonce),
      chain: evm ? "EVM" : "SOLANA",
    };
  }

  /** Proves ownership; if the attempt already has an account, the wallet is also saved to it. */
  async verifyWallet(id: string, token: string | undefined, signature: string) {
    const a = await this.open(id, token);
    if (a.walletVerified) return { verified: true };
    const nonce = await this.redis.get(this.nonceKey(id));
    if (!nonce)
      throw new BadRequestException(
        "No pending verification — request a nonce first",
      );
    const message = this.walletMessage(a.form.title, a.walletAddress, nonce);
    let ok = false;
    if (/^0x/i.test(a.walletAddress)) {
      try {
        ok =
          verifyMessage(message, signature).toLowerCase() ===
          a.walletAddress.toLowerCase();
      } catch {
        ok = false;
      }
    } else ok = verifySolanaSignature(a.walletAddress, message, signature);
    if (!ok)
      throw new BadRequestException(
        "Signature does not match the wallet address",
      );
    await this.redis.del(this.nonceKey(id));
    await this.prisma.formAttempt.update({
      where: { id },
      data: { walletVerified: true },
    });
    if (a.responseId) {
      const r = await this.prisma.formResponse.findUnique({
        where: { id: a.responseId },
        select: { userId: true },
      });
      if (r?.userId) {
        const count = await this.prisma.walletConnection.count({
          where: { userId: r.userId },
        });
        await this.prisma.walletConnection.upsert({
          where: {
            userId_walletAddress: {
              userId: r.userId,
              walletAddress: a.walletAddress,
            },
          },
          create: {
            userId: r.userId,
            walletAddress: a.walletAddress,
            walletType: /^0x/i.test(a.walletAddress) ? "METAMASK" : "PHANTOM",
            isPrimary: count === 0,
          },
          update: {},
        });
      }
    }
    return { verified: true };
  }

  // ─── submit ──────────────────────────────────────────────────────────────────

  bearerUser(authHeader?: string): string | null {
    const t = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
    if (!t) return null;
    try {
      return this.jwt.verify<{ sub: string }>(t, {
        secret: this.config.get<string>("JWT_ACCESS_SECRET"),
      }).sub;
    } catch {
      return null;
    }
  }

  async createAccount(acc: AccountDto) {
    if (!acc.agree)
      throw new BadRequestException(
        "You must agree to the Terms of Service and Privacy Policy",
      );
    const parts = acc.fullName.trim().split(/\s+/);
    const firstName = parts.shift() ?? "";
    const lastName = parts.join(" ") || "-";
    if (!firstName) throw new BadRequestException("Enter your full name");
    const r = await this.auth.register({
      firstName,
      lastName,
      email: acc.email,
      password: acc.password,
      country: acc.country,
      role: "INDIVIDUAL",
    } as never);
    await this.prisma.userProfile.updateMany({
      where: { userId: r.userId },
      data: { country: acc.country },
    });
    return r.userId;
  }

  async submit(
    id: string,
    token: string | undefined,
    dto: SubmitAttemptDto,
    authHeader?: string,
  ) {
    const a = await this.open(id, token);
    if (a.submittedAt) return this.result(a);
    let userId = this.bearerUser(authHeader);
    if (!userId) {
      if (!dto.account)
        throw new BadRequestException(
          "Create an account to submit your responses",
        );
      userId = await this.createAccount(dto.account);
    }
    const country = dto.account?.country ?? null;
    return this.finalize(a, userId, dto.answers ?? {}, country);
  }

  /** Attaches an account to a quiz that was auto-submitted (tab limit / timer) before the guest signed up. */
  async claim(
    id: string,
    token: string | undefined,
    account: AccountDto,
    authHeader?: string,
  ) {
    const a = await this.open(id, token);
    if (!a.submittedAt || !a.responseId)
      throw new BadRequestException("Nothing to claim yet");
    const resp = await this.prisma.formResponse.findUnique({
      where: { id: a.responseId },
    });
    if (resp?.userId)
      throw new ConflictException("This result already belongs to an account");
    const userId =
      this.bearerUser(authHeader) ?? (await this.createAccount(account));
    await this.prisma.formResponse.update({
      where: { id: a.responseId },
      data: { userId, country: account?.country ?? resp?.country ?? null },
    });
    return { claimed: true };
  }

  private async finalize(
    a: FormAttempt & { form?: Form },
    userId: string | null,
    finalAnswers: Record<string, unknown>,
    country: string | null = null,
  ) {
    const f =
      a.form ??
      (await this.prisma.form.findUniqueOrThrow({ where: { id: a.formId } }));
    const now = Date.now();
    const onTime = !a.deadlineAt || now <= a.deadlineAt.getTime() + GRACE_MS;
    const answers: Obj = { ...(a.answers as Obj) };
    if (onTime) {
      const qs = new Set(this.questions(f).map((q) => q.id));
      for (const [k, v] of Object.entries(finalAnswers))
        if (qs.has(k)) {
          if (answered(v)) answers[k] = v;
          else delete answers[k];
        }
    }
    const qs = this.questions(f);
    let earned = 0,
      total = 0,
      correct = 0;
    for (const q of qs) {
      total += q.points;
      if (answered(answers[q.id]) && sameAnswer(answers[q.id], q.correct)) {
        earned += q.points;
        correct++;
      }
    }
    const score = total ? Math.round((earned / total) * 100) : 0;
    const pass = Number(((f.settings as Obj) ?? {}).passingScore ?? 60);
    const limit = f.timerMinutes ? f.timerMinutes * 60 : null;
    const spent = Math.max(
      1,
      Math.round(
        (Math.min(now, a.deadlineAt?.getTime() ?? now) -
          a.startedAt.getTime()) /
          1000,
      ),
    );
    const flags = [...a.flags];
    if (a.tabSwitches > 0 && ((f.settings as Obj) ?? {}).tabSwitchMonitoring)
      flags.push("TAB_SWITCH");
    const tasks = this.tasks(f);
    const socialDone = tasks.length
      ? tasks.every((t) => (a.social as Obj)[t.platform])
      : null;
    let profileCountry: string | null = country;
    if (!profileCountry && userId)
      profileCountry =
        (
          await this.prisma.userProfile.findUnique({
            where: { userId },
            select: { country: true },
          })
        )?.country ?? null;

    const resp = await this.prisma.$transaction(async (tx) => {
      const r = await tx.formResponse.create({
        data: {
          formId: f.id,
          userId,
          walletAddress: a.walletAddress,
          answers: answers as Prisma.InputJsonValue,
          score,
          status: score >= pass ? "COMPLETED" : "FAILED",
          timeSpentSec: limit ? Math.min(spent, limit) : spent,
          flags,
          country: profileCountry,
          socialTasksDone: socialDone,
        },
      });
      await tx.formAttempt.update({
        where: { id: a.id },
        data: {
          submittedAt: new Date(),
          responseId: r.id,
          answers: answers as Prisma.InputJsonValue,
        },
      });
      return r;
    });
    return this.resultFrom(
      f,
      resp.id,
      score,
      pass,
      correct,
      qs.length,
      resp.timeSpentSec,
    );
  }

  private async result(a: FormAttempt & { form: Form }) {
    const r = await this.prisma.formResponse.findUnique({
      where: { id: a.responseId! },
    });
    const qs = this.questions(a.form);
    const answers = (a.answers as Obj) ?? {};
    const correct = qs.filter(
      (q) => answered(answers[q.id]) && sameAnswer(answers[q.id], q.correct),
    ).length;
    return this.resultFrom(
      a.form,
      a.responseId!,
      r?.score ?? 0,
      Number(((a.form.settings as Obj) ?? {}).passingScore ?? 60),
      correct,
      qs.length,
      r?.timeSpentSec ?? null,
    );
  }

  private async resultFrom(
    f: Form,
    responseId: string,
    score: number,
    pass: number,
    correct: number,
    total: number,
    time: number | null,
  ) {
    const [better, resp, attempt] = await Promise.all([
      this.prisma.formResponse.count({
        where: { formId: f.id, score: { gt: score } },
      }),
      this.prisma.formResponse.findUnique({
        where: { id: responseId },
        select: { userId: true },
      }),
      this.prisma.formAttempt.findUnique({
        where: { responseId },
        select: { walletVerified: true },
      }),
    ]);
    const hasReward = !!(f.reward as Obj | null)?.enabled;
    const walletVerified = attempt?.walletVerified ?? false;
    return {
      responseId,
      score,
      passed: score >= pass,
      passingScore: pass,
      correctCount: correct,
      totalQuestions: total,
      timeSpentSec: time,
      rank: better + 1,
      accountPending: !resp?.userId,
      walletVerified,
      // Only worth asking when there is a reward and the participant passed.
      verifyWalletPrompt: hasReward && score >= pass && !walletVerified,
    };
  }
}
