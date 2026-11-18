import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Cron, CronExpression } from "@nestjs/schedule";
import { randomUUID } from "crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { MessagingService } from "./messaging.service";
import { MessagingSafetyService } from "./messaging-safety.service";
import { PresenceService } from "./presence.service";
import { RealtimeService } from "./realtime.service";

const RING_SECONDS = 45;
const MAX_CALL_HOURS = 4;
const TOKEN_TTL = "2h";

/**
 * One-to-one audio and video calls on LiveKit (hosted or self-run). This server only creates the
 * call, signals the other person and hands out short-lived join tokens; the media goes through LiveKit.
 * Needs LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET.
 */
@Injectable()
export class MessagingCallsService {
  private readonly log = new Logger(MessagingCallsService.name);
  private readonly url?: string;
  private readonly apiKey?: string;
  private readonly apiSecret?: string;

  constructor(
    config: ConfigService,
    private prisma: PrismaService,
    private jwt: JwtService,
    private messaging: MessagingService,
    private safety: MessagingSafetyService,
    private presence: PresenceService,
    private realtime: RealtimeService,
    private notifications: NotificationsService,
  ) {
    this.url = config.get<string>("LIVEKIT_URL") || undefined;
    this.apiKey = config.get<string>("LIVEKIT_API_KEY") || undefined;
    this.apiSecret = config.get<string>("LIVEKIT_API_SECRET") || undefined;
  }

  get enabled() {
    return !!(this.url && this.apiKey && this.apiSecret);
  }

  private requireEnabled() {
    if (!this.enabled)
      throw new ServiceUnavailableException(
        "Calls aren't set up on this server",
      );
  }

  /** A LiveKit access token: an HS256 JWT signed with the API secret that grants joining one room. */
  private token(roomName: string, userId: string, name: string, kind: string) {
    return this.jwt.sign(
      {
        name,
        video: {
          room: roomName,
          roomJoin: true,
          canPublish: true,
          canSubscribe: true,
          canPublishSources:
            kind === "VIDEO"
              ? ["microphone", "camera", "screen_share"]
              : ["microphone"],
        },
      },
      {
        secret: this.apiSecret!,
        algorithm: "HS256",
        issuer: this.apiKey!,
        subject: userId,
        expiresIn: TOKEN_TTL,
      },
    );
  }

  private async nameOf(userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        profile: {
          select: {
            displayName: true,
            firstName: true,
            username: true,
            avatarKey: true,
          },
        },
      },
    });
    return {
      name:
        u?.profile?.displayName ??
        u?.profile?.firstName ??
        u?.profile?.username ??
        "Someone",
      avatarKey: u?.profile?.avatarKey ?? null,
    };
  }

  private async log_(
    call: {
      id: string;
      conversationId: string;
      callerId: string;
      kind: string;
    },
    status: string,
    durationSec?: number | null,
  ) {
    await this.messaging
      .sendMessage(call.conversationId, call.callerId, "", undefined, {
        kind: "CALL_LOG",
        metadata: {
          callId: call.id,
          kind: call.kind,
          status,
          durationSec: durationSec ?? null,
        },
        system: true,
      })
      .catch(() => {});
  }

  private async loadFor(callId: string, userId: string) {
    const call = await this.prisma.conversationCall.findUnique({
      where: { id: callId },
    });
    if (!call || (call.callerId !== userId && call.calleeId !== userId))
      throw new NotFoundException("Call not found");
    return call;
  }

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  getConfig() {
    return {
      enabled: this.enabled,
      url: this.enabled ? this.url : null,
      ringSeconds: RING_SECONDS,
    };
  }

  async start(conversationId: string, userId: string, kind: "AUDIO" | "VIDEO") {
    this.requireEnabled();
    await this.safety.assertNotRestricted(userId);

    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { participants: { select: { userId: true } } },
    });
    if (!conv || !conv.participants.some((p) => p.userId === userId))
      throw new ForbiddenException("Not a participant");
    if (conv.isGroup)
      throw new BadRequestException("Calls are one-to-one for now");
    const calleeId = conv.participants.find((p) => p.userId !== userId)?.userId;
    if (!calleeId) throw new BadRequestException("Nobody to call");
    if (await this.safety.isBlockedEitherWay(userId, calleeId))
      throw new ForbiddenException("You can't call this person");

    await this.expireStale();
    const busy = await this.prisma.conversationCall.findFirst({
      where: {
        status: { in: ["RINGING", "ACTIVE"] },
        OR: [
          { callerId: userId },
          { calleeId: userId },
          { callerId: calleeId },
          { calleeId },
        ],
      },
    });
    if (busy)
      throw new ConflictException(
        busy.conversationId === conversationId
          ? "There's already a call in this conversation"
          : "One of you is already in a call",
      );

    const roomName = `call_${randomUUID()}`;
    let call;
    try {
      call = await this.prisma.conversationCall.create({
        data: { conversationId, callerId: userId, calleeId, kind, roomName },
      });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002")
        throw new ConflictException(
          "There's already a call in this conversation",
        );
      throw e;
    }

    const caller = await this.nameOf(userId);
    const payload = {
      callId: call.id,
      conversationId,
      kind,
      caller: { id: userId, ...caller },
      ringSeconds: RING_SECONDS,
    };
    this.realtime.toUser(calleeId, "incomingCall", payload).catch(() => {});
    // Not connected right now: a notification is the only way to reach them.
    if (!(await this.presence.isOnline(calleeId))) {
      this.notifications
        .notify(
          calleeId,
          "INCOMING_CALL",
          `${caller.name} is calling`,
          kind === "VIDEO" ? "Video call" : "Voice call",
          { conversationId },
        )
        .catch(() => {});
    }
    // Best effort; the sweep below is the safety net if this server restarts.
    setTimeout(
      () => this.expireOne(call.id).catch(() => {}),
      RING_SECONDS * 1000 + 500,
    ).unref?.();

    return {
      callId: call.id,
      roomName,
      kind,
      url: this.url,
      token: this.token(roomName, userId, caller.name, kind),
    };
  }

  async accept(callId: string, userId: string) {
    this.requireEnabled();
    const call = await this.loadFor(callId, userId);
    if (call.calleeId !== userId)
      throw new ForbiddenException("Only the person being called can answer");
    const { count } = await this.prisma.conversationCall.updateMany({
      where: {
        id: callId,
        status: "RINGING",
        createdAt: { gte: new Date(Date.now() - (RING_SECONDS + 5) * 1000) },
      },
      data: { status: "ACTIVE", answeredAt: new Date() },
    });
    if (!count) throw new ConflictException("This call is no longer ringing");
    const me = await this.nameOf(userId);
    this.realtime
      .toUser(call.callerId, "callAccepted", {
        callId,
        conversationId: call.conversationId,
      })
      .catch(() => {});
    return {
      callId,
      roomName: call.roomName,
      kind: call.kind,
      url: this.url,
      token: this.token(call.roomName, userId, me.name, call.kind),
    };
  }

  async decline(callId: string, userId: string) {
    const call = await this.loadFor(callId, userId);
    if (call.calleeId !== userId)
      throw new ForbiddenException("Only the person being called can decline");
    const { count } = await this.prisma.conversationCall.updateMany({
      where: { id: callId, status: "RINGING" },
      data: { status: "DECLINED", endedAt: new Date() },
    });
    if (!count) throw new ConflictException("This call is no longer ringing");
    this.realtime
      .toUser(call.callerId, "callEnded", {
        callId,
        status: "DECLINED",
        conversationId: call.conversationId,
      })
      .catch(() => {});
    await this.log_(call, "DECLINED");
    return { status: "DECLINED" };
  }

  /** Hang up: cancels a call that is still ringing, or ends one in progress. */
  async end(callId: string, userId: string) {
    const call = await this.loadFor(callId, userId);
    if (call.status === "RINGING") {
      if (call.callerId !== userId)
        throw new BadRequestException("Use decline to refuse a call");
      const { count } = await this.prisma.conversationCall.updateMany({
        where: { id: callId, status: "RINGING" },
        data: { status: "CANCELLED", endedAt: new Date() },
      });
      if (count) {
        this.realtime
          .toUser(call.calleeId, "callEnded", {
            callId,
            status: "CANCELLED",
            conversationId: call.conversationId,
          })
          .catch(() => {});
        await this.log_(call, "MISSED");
      }
      return { status: "CANCELLED" };
    }
    if (call.status !== "ACTIVE") return { status: call.status };
    const endedAt = new Date();
    const durationSec = call.answeredAt
      ? Math.max(
          0,
          Math.round((endedAt.getTime() - call.answeredAt.getTime()) / 1000),
        )
      : 0;
    const { count } = await this.prisma.conversationCall.updateMany({
      where: { id: callId, status: "ACTIVE" },
      data: { status: "ENDED", endedAt, durationSec },
    });
    if (count) {
      const other = call.callerId === userId ? call.calleeId : call.callerId;
      this.realtime
        .toUser(other, "callEnded", {
          callId,
          status: "ENDED",
          durationSec,
          conversationId: call.conversationId,
        })
        .catch(() => {});
      await this.log_(call, "ENDED", durationSec);
    }
    return { status: "ENDED", durationSec };
  }

  /** A fresh token for someone already in the call (for example after a reconnect). */
  async refreshToken(callId: string, userId: string) {
    this.requireEnabled();
    const call = await this.loadFor(callId, userId);
    if (
      call.status !== "ACTIVE" &&
      !(call.status === "RINGING" && call.callerId === userId)
    ) {
      throw new ConflictException("This call has ended");
    }
    const me = await this.nameOf(userId);
    return {
      roomName: call.roomName,
      url: this.url,
      token: this.token(call.roomName, userId, me.name, call.kind),
    };
  }

  // ─── Timeouts ─────────────────────────────────────────────────────────────

  private async expireOne(callId: string) {
    const call = await this.prisma.conversationCall.findUnique({
      where: { id: callId },
    });
    if (!call || call.status !== "RINGING") return;
    const { count } = await this.prisma.conversationCall.updateMany({
      where: { id: callId, status: "RINGING" },
      data: { status: "MISSED", endedAt: new Date() },
    });
    if (!count) return;
    this.realtime
      .toUser(call.callerId, "callEnded", {
        callId,
        status: "MISSED",
        conversationId: call.conversationId,
      })
      .catch(() => {});
    this.realtime
      .toUser(call.calleeId, "callEnded", {
        callId,
        status: "MISSED",
        conversationId: call.conversationId,
      })
      .catch(() => {});
    await this.log_(call, "MISSED");
    const caller = await this.nameOf(call.callerId);
    this.notifications
      .notify(
        call.calleeId,
        "MISSED_CALL",
        `Missed call from ${caller.name}`,
        undefined,
        { conversationId: call.conversationId },
      )
      .catch(() => {});
  }

  private async expireStale() {
    const stale = await this.prisma.conversationCall.findMany({
      where: {
        status: "RINGING",
        createdAt: { lt: new Date(Date.now() - RING_SECONDS * 1000) },
      },
      select: { id: true },
      take: 100,
    });
    for (const c of stale) await this.expireOne(c.id).catch(() => {});

    // A call nobody hung up on (closed tab, crash) is closed after a few hours.
    const old = await this.prisma.conversationCall.findMany({
      where: {
        status: "ACTIVE",
        answeredAt: { lt: new Date(Date.now() - MAX_CALL_HOURS * 3_600_000) },
      },
      select: {
        id: true,
        conversationId: true,
        callerId: true,
        kind: true,
        answeredAt: true,
      },
      take: 100,
    });
    for (const c of old) {
      const durationSec = Math.round(
        (Date.now() - c.answeredAt!.getTime()) / 1000,
      );
      const { count } = await this.prisma.conversationCall.updateMany({
        where: { id: c.id, status: "ACTIVE" },
        data: { status: "ENDED", endedAt: new Date(), durationSec },
      });
      if (count) await this.log_(c, "ENDED", durationSec);
    }
  }

  @Cron(CronExpression.EVERY_MINUTE, { name: "call-timeouts" })
  async sweep() {
    try {
      await this.expireStale();
    } catch (e) {
      this.log.warn(`Call sweep failed: ${(e as Error).message}`);
    }
  }
}
