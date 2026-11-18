import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomBytes } from "crypto";
import {
  JsonRpcProvider,
  formatEther,
  formatUnits,
  parseEther,
  verifyMessage,
} from "ethers";
import { PrismaService } from "../../prisma/prisma.service";
import { RedisService } from "../../redis/redis.service";
import {
  isSolanaAddress,
  verifySolanaSignature,
} from "../individual-settings/solana.util";
import { ConnectSenderWalletDto } from "./dto/sender.dto";
import { chainByChainId, chainByKey } from "./sender-chains";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const NONCE_TTL_S = 5 * 60;
// ~21k base + per-recipient transfer cost, used for the "next batch" estimate.
const GAS_BASE = 50_000n;
const GAS_PER_RECIPIENT = 35_000n;

export function normalizeAddress(address: string): string | null {
  const a = address.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return a.toLowerCase();
  if (isSolanaAddress(a)) return a;
  return null;
}

@Injectable()
export class SenderWalletService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private config: ConfigService,
  ) {}

  private nonceKey(userId: string, address: string) {
    return `sender-nonce:${userId}:${address.toLowerCase()}`;
  }

  private message(address: string, nonce: string) {
    return (
      `Sign in to the Web3Broadcast Multi Token Sender.\n\n` +
      `Wallet: ${address}\n` +
      `Nonce: ${nonce}`
    );
  }

  async getNonce(userId: string, walletAddress: string) {
    if (!normalizeAddress(walletAddress)) {
      throw new BadRequestException("Invalid wallet address");
    }
    const nonce = randomBytes(16).toString("hex");
    await this.redis.set(
      this.nonceKey(userId, walletAddress),
      nonce,
      NONCE_TTL_S,
    );
    return { nonce, message: this.message(walletAddress, nonce) };
  }

  /** Verifies the signature and opens (or replaces) the user's wallet session. Also used to re-verify. */
  async connect(userId: string, dto: ConnectSenderWalletDto) {
    const address = normalizeAddress(dto.walletAddress);
    if (!address) throw new BadRequestException("Invalid wallet address");
    const solana = !/^0x/i.test(address);

    const key = this.nonceKey(userId, dto.walletAddress);
    const nonce = await this.redis.get(key);
    if (!nonce) {
      throw new BadRequestException(
        "No pending verification — call GET /multi-token-sender/wallet/nonce first",
      );
    }
    const message = this.message(dto.walletAddress, nonce);
    if (solana) {
      if (!verifySolanaSignature(dto.walletAddress, message, dto.signature)) {
        throw new BadRequestException(
          "Signature does not match the wallet address",
        );
      }
    } else {
      let recovered: string;
      try {
        recovered = verifyMessage(message, dto.signature);
      } catch {
        throw new BadRequestException("Invalid signature");
      }
      if (recovered.toLowerCase() !== address) {
        throw new BadRequestException(
          "Signature does not match the wallet address",
        );
      }
    }
    await this.redis.del(key);

    const now = new Date();
    const session = await this.prisma.$transaction(async (tx) => {
      await tx.senderWalletSession.updateMany({
        where: { userId, disconnectedAt: null },
        data: { disconnectedAt: now },
      });
      return tx.senderWalletSession.create({
        data: {
          userId,
          walletAddress: address,
          walletType: dto.walletType ?? (solana ? "PHANTOM" : "METAMASK"),
          chainId: dto.chainId,
          expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
        },
      });
    });
    return this.present(session);
  }

  async disconnect(userId: string) {
    const { count } = await this.prisma.senderWalletSession.updateMany({
      where: { userId, disconnectedAt: null },
      data: { disconnectedAt: new Date() },
    });
    return { disconnected: count > 0 };
  }

  async getActiveSession(userId: string) {
    return this.prisma.senderWalletSession.findFirst({
      where: { userId, disconnectedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { verifiedAt: "desc" },
    });
  }

  async requireSession(userId: string) {
    const s = await this.getActiveSession(userId);
    if (!s) {
      throw new ForbiddenException(
        "Wallet not connected or session expired — connect and verify your wallet",
      );
    }
    return s;
  }

  private present(s: {
    id: string;
    walletAddress: string;
    walletType: string;
    chainId: number | null;
    verifiedAt: Date;
    expiresAt: Date;
  }) {
    const chain = chainByChainId(s.chainId);
    return {
      id: s.id,
      walletAddress: s.walletAddress,
      walletType: s.walletType,
      chainId: s.chainId,
      network: chain ? `${chain.name} Mainnet` : null,
      chain: chain?.key ?? null,
      verifiedAt: s.verifiedAt,
      expiresAt: s.expiresAt,
    };
  }

  async getStatus(userId: string) {
    const s = await this.getActiveSession(userId);
    return { connected: !!s, wallet: s ? this.present(s) : null };
  }

  private provider(chain: {
    family: string;
    chainId: number | null;
    rpcEnv: string | null;
  }) {
    if (chain.family !== "EVM" || !chain.rpcEnv || chain.chainId == null)
      return null;
    const rpc = this.config.get<string>(chain.rpcEnv);
    return rpc
      ? new JsonRpcProvider(rpc, chain.chainId, { staticNetwork: true })
      : null;
  }

  /**
   * Receipt lookup for "Check Status". Returns null when the chain cannot be checked
   * (no RPC configured, non-EVM chain, or RPC error), PENDING when not yet mined.
   */
  async getReceipt(
    chainKey: string,
    txHash: string,
  ): Promise<{
    status: "SUCCESS" | "FAILED" | "PENDING";
    gasUsed?: string;
  } | null> {
    const chain = chainByKey(chainKey);
    const provider = chain && this.provider(chain);
    if (!provider || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) return null;
    try {
      const r = await provider.getTransactionReceipt(txHash);
      if (!r) return { status: "PENDING" };
      return {
        status: r.status === 1 ? "SUCCESS" : "FAILED",
        gasUsed: formatEther(r.gasUsed * r.gasPrice),
      };
    } catch {
      return null;
    } finally {
      provider.destroy();
    }
  }

  /** Native-coin gas estimate for sending to `recipients` wallets. Null when no RPC (or non-EVM). */
  async estimateGas(
    chainKey: string,
    recipients: number,
  ): Promise<string | null> {
    const chain = chainByKey(chainKey);
    const provider = chain && this.provider(chain);
    if (!provider || recipients <= 0) return null;
    try {
      const fee = await provider.getFeeData();
      const gasPrice = fee.maxFeePerGas ?? fee.gasPrice;
      if (!gasPrice) return null;
      return formatEther(
        gasPrice * (GAS_BASE + GAS_PER_RECIPIENT * BigInt(recipients)),
      );
    } catch {
      return null;
    } finally {
      provider.destroy();
    }
  }

  /**
   * "Gas Health" panel and retry cost estimates. Everything is null without SENDER_RPC_<CHAIN>
   * (or for non-EVM chains); the congestion level is a heuristic based on per-chain gwei thresholds.
   */
  async getGasInfo(userId: string, chainKey: string, wallets: number) {
    const chain = chainByKey(chainKey);
    const out = {
      chain: chainKey,
      nativeSymbol: chain?.nativeSymbol ?? null,
      wallets,
      balance: null as string | null,
      gasPriceGwei: null as string | null,
      estCost: null as string | null,
      balanceAfter: null as string | null,
      sufficient: null as boolean | null,
      network: {
        status: "UNKNOWN" as "NORMAL" | "MODERATE" | "HIGH" | "UNKNOWN",
        label: "Unknown",
        advice:
          "Network status unavailable — gas data needs an RPC endpoint for this chain.",
      },
    };
    const provider = chain && this.provider(chain);
    if (!provider) return out;
    try {
      const session = await this.getActiveSession(userId);
      const fee = await provider.getFeeData();
      const gasPrice = fee.maxFeePerGas ?? fee.gasPrice;
      if (gasPrice) {
        const gwei = Number(formatUnits(gasPrice, "gwei"));
        out.gasPriceGwei = gwei.toFixed(gwei < 1 ? 3 : 1);
        if (wallets > 0) {
          out.estCost = formatEther(
            gasPrice * (GAS_BASE + GAS_PER_RECIPIENT * BigInt(wallets)),
          );
        }
        const [mod, high] = chain.gweiThresholds ?? [25, 60];
        out.network =
          gwei >= high
            ? {
                status: "HIGH",
                label: "High congestion",
                advice:
                  "Network is heavily congested. Retrying now will be expensive — wait for gas prices to drop or schedule the retry for off-peak.",
              }
            : gwei >= mod
              ? {
                  status: "MODERATE",
                  label: "Moderate congestion",
                  advice:
                    "Network is moderately congested. Consider waiting 15–30 min for gas prices to stabilise before bulk retry.",
                }
              : {
                  status: "NORMAL",
                  label: "Normal",
                  advice:
                    "Network conditions are normal — a good time to retry.",
                };
      }
      if (session && /^0x/.test(session.walletAddress)) {
        const bal = await provider.getBalance(session.walletAddress);
        out.balance = formatEther(bal);
        if (out.estCost) {
          const after = bal - parseEther(out.estCost);
          out.balanceAfter = formatEther(after);
          out.sufficient = after >= 0n;
        }
      }
    } catch {
      // RPC trouble: return whatever was gathered.
    } finally {
      provider.destroy();
    }
    return out;
  }

  /** "Wallet Balance"/"Wallet Health" panels. Balance/gas need SENDER_RPC_<CHAIN>; otherwise null. */
  async getHealth(userId: string, chainKey?: string, recipients?: number) {
    const session = await this.getActiveSession(userId);
    const chain =
      (chainKey && chainByKey(chainKey)) ||
      chainByChainId(session?.chainId) ||
      chainByKey("ETH")!;

    let balance: string | null = null;
    if (session && /^0x/.test(session.walletAddress)) {
      const provider = this.provider(chain);
      if (provider) {
        try {
          balance = formatEther(
            await provider.getBalance(session.walletAddress),
          );
        } catch {
          // RPC unavailable: leave balance null rather than failing the page.
        } finally {
          provider.destroy();
        }
      }
    }

    let n = recipients;
    if (n == null) {
      const pending = await this.prisma.distribution.findFirst({
        where: {
          ownerId: userId,
          chain: chain.key,
          status: { in: ["DRAFT", "PENDING", "PROCESSING", "SCHEDULED"] },
        },
        orderBy: { createdAt: "desc" },
        select: { recipientCount: true, sentCount: true },
      });
      n = pending ? Math.max(pending.recipientCount - pending.sentCount, 0) : 0;
    }

    return {
      chain: chain.key,
      nativeSymbol: chain.nativeSymbol,
      balance,
      gasEstimate: await this.estimateGas(chain.key, n),
      signatureStatus: session ? "VERIFIED" : "UNVERIFIED",
      duplicateProtection: "ACTIVE",
      adminPermissions: "GRANTED",
      needsReverify: !session,
    };
  }
}
