import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";

const CHALLENGE_TTL_S = 300;
const MAX_KEYS = 10;

/** Hardware security keys and passkeys (WebAuthn), used as a second factor. */
@Injectable()
export class WebAuthnService {
  private readonly rpID: string;
  private readonly rpName: string;
  private readonly origins: string[];

  constructor(
    config: ConfigService,
    private prisma: PrismaService,
    private redis: RedisService,
  ) {
    const front = config.get<string>("FRONTEND_URL", "http://localhost:5173");
    this.rpID = config.get<string>("WEBAUTHN_RP_ID") || new URL(front).hostname;
    this.rpName = config.get<string>("WEBAUTHN_RP_NAME", "Web3Broadcast");
    this.origins = (config.get<string>("WEBAUTHN_ORIGINS") || front)
      .split(",")
      .map((o) => o.trim().replace(/\/$/, ""))
      .filter(Boolean);
  }

  // ─── Registration (Settings) ──────────────────────────────────────────────

  async hasKeys(userId: string) {
    return (
      (await this.prisma.webAuthnCredential.count({ where: { userId } })) > 0
    );
  }

  async list(userId: string) {
    const rows = await this.prisma.webAuthnCredential.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      deviceType: r.deviceType,
      backedUp: r.backedUp,
      createdAt: r.createdAt,
      lastUsedAt: r.lastUsedAt,
    }));
  }

  async registrationOptions(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        profile: { select: { displayName: true } },
      },
    });
    const existing = await this.prisma.webAuthnCredential.findMany({
      where: { userId },
      select: { credentialId: true, transports: true },
    });
    if (existing.length >= MAX_KEYS)
      throw new BadRequestException(`You can register up to ${MAX_KEYS} keys`);

    const options = await generateRegistrationOptions({
      rpName: this.rpName,
      rpID: this.rpID,
      userID: new TextEncoder().encode(user.id),
      userName: user.email,
      userDisplayName: user.profile?.displayName ?? user.email,
      attestationType: "none",
      excludeCredentials: existing.map((c) => ({
        id: c.credentialId,
        transports: c.transports as any,
      })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });
    await this.redis.set(
      `webauthn:reg:${userId}`,
      options.challenge,
      CHALLENGE_TTL_S,
    );
    return options;
  }

  async verifyRegistration(
    userId: string,
    response: RegistrationResponseJSON,
    name: string,
  ) {
    const expectedChallenge = await this.redis.get(`webauthn:reg:${userId}`);
    if (!expectedChallenge)
      throw new BadRequestException("Registration expired. Start again.");
    let result;
    try {
      result = await verifyRegistrationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.origins,
        expectedRPID: this.rpID,
        requireUserVerification: false,
      });
    } catch (e) {
      throw new BadRequestException(
        `Could not verify the key: ${(e as Error).message}`,
      );
    }
    if (!result.verified || !result.registrationInfo)
      throw new BadRequestException("Could not verify the key");
    await this.redis.del(`webauthn:reg:${userId}`);

    const { credential, credentialDeviceType, credentialBackedUp } =
      result.registrationInfo;
    try {
      const row = await this.prisma.webAuthnCredential.create({
        data: {
          userId,
          credentialId: credential.id,
          publicKey: Buffer.from(credential.publicKey),
          counter: BigInt(credential.counter),
          transports: (credential.transports as string[] | undefined) ?? [],
          deviceType: credentialDeviceType,
          backedUp: credentialBackedUp,
          name: name.trim().slice(0, 60) || "Security key",
        },
      });
      return { id: row.id, name: row.name };
    } catch (e) {
      if ((e as { code?: string }).code === "P2002")
        throw new ConflictException("This key is already registered");
      throw e;
    }
  }

  async remove(userId: string, id: string) {
    const { count } = await this.prisma.webAuthnCredential.deleteMany({
      where: { id, userId },
    });
    if (!count) throw new NotFoundException("Key not found");
    return { removed: true };
  }

  // ─── Sign-in ──────────────────────────────────────────────────────────────

  async authenticationOptions(userId: string, challengeKey: string) {
    const creds = await this.prisma.webAuthnCredential.findMany({
      where: { userId },
      select: { credentialId: true, transports: true },
    });
    if (!creds.length)
      throw new BadRequestException("No security keys registered");
    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      allowCredentials: creds.map((c) => ({
        id: c.credentialId,
        transports: c.transports as any,
      })),
      userVerification: "preferred",
    });
    await this.redis.set(
      `webauthn:auth:${challengeKey}`,
      options.challenge,
      CHALLENGE_TTL_S,
    );
    return options;
  }

  /** True when the key's signature checks out. Also advances the key's use counter (clone detection). */
  async verifyAuthentication(
    userId: string,
    challengeKey: string,
    response: AuthenticationResponseJSON,
  ): Promise<boolean> {
    const expectedChallenge = await this.redis.get(
      `webauthn:auth:${challengeKey}`,
    );
    if (!expectedChallenge) return false;
    const cred = await this.prisma.webAuthnCredential.findFirst({
      where: { userId, credentialId: response?.id },
    });
    if (!cred) return false;
    try {
      const r = await verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.origins,
        expectedRPID: this.rpID,
        credential: {
          id: cred.credentialId,
          publicKey: new Uint8Array(cred.publicKey),
          counter: Number(cred.counter),
          transports: cred.transports as any,
        },
        requireUserVerification: false,
      });
      if (!r.verified) return false;
      await this.redis.del(`webauthn:auth:${challengeKey}`);
      await this.prisma.webAuthnCredential.update({
        where: { id: cred.id },
        data: {
          counter: BigInt(r.authenticationInfo.newCounter),
          lastUsedAt: new Date(),
        },
      });
      return true;
    } catch {
      return false;
    }
  }
}
