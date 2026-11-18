import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Contract, JsonRpcProvider, formatUnits } from "ethers";
import { chainByKey } from "../multi-token-sender/sender-chains";

type Obj = Record<string, any>;
const ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
];

export interface VotingToken {
  chain: string;
  address: string;
}

/**
 * Reads voting power from an ERC-20 / ERC-721 / staking contract (all expose balanceOf).
 * A snapshot block is pinned when the proposal goes live, so buying tokens afterwards doesn't add weight.
 * Historical reads need an archive-capable RPC; if the node refuses, the live balance is used and flagged.
 */
@Injectable()
export class GovernancePowerService {
  private readonly log = new Logger(GovernancePowerService.name);
  constructor(private config: ConfigService) {}

  token(settings: Obj): VotingToken | null {
    const t = settings?.votingToken;
    return t?.chain && t?.address
      ? { chain: String(t.chain).toUpperCase(), address: String(t.address) }
      : null;
  }

  private provider(chainKey: string) {
    const chain = chainByKey(chainKey);
    const rpc = chain?.rpcEnv
      ? this.config.get<string>(chain.rpcEnv)
      : undefined;
    if (!chain || chain.family !== "EVM" || chain.chainId == null || !rpc) {
      throw new BadRequestException(
        `Voting power can't be read on ${chainKey}: no RPC configured (SENDER_RPC_${chainKey})`,
      );
    }
    return new JsonRpcProvider(rpc, chain.chainId, { staticNetwork: true });
  }

  private decimals(settings: Obj, c: Contract) {
    return settings.votingPowerSource === "NFT"
      ? Promise.resolve(0)
      : c
          .decimals()
          .then(Number)
          .catch(() => 18);
  }

  /** Called when a weighted proposal is published: pins the block and the total supply (if the contract has one). */
  async snapshot(settings: Obj): Promise<{
    block: number;
    totalSupply: string | null;
    takenAt: string;
  } | null> {
    const t = this.token(settings);
    if (!t) return null;
    const p = this.provider(t.chain);
    try {
      const c = new Contract(t.address, ABI, p);
      const [block, dec] = await Promise.all([
        p.getBlockNumber(),
        this.decimals(settings, c),
      ]);
      const supply = await c
        .totalSupply({ blockTag: block })
        .then((v: bigint) => formatUnits(v, dec))
        .catch(() => null);
      return { block, totalSupply: supply, takenAt: new Date().toISOString() };
    } finally {
      p.destroy();
    }
  }

  /** Voting weight of a wallet at the snapshot (or live when the node can't serve history). */
  async weight(
    settings: Obj,
    wallet: string,
  ): Promise<{ weight: string; basis: "SNAPSHOT" | "LIVE" }> {
    const t = this.token(settings);
    if (!t) throw new BadRequestException("This proposal has no voting token");
    const p = this.provider(t.chain);
    try {
      const c = new Contract(t.address, ABI, p);
      const dec = await this.decimals(settings, c);
      const block: number | undefined = settings.snapshot?.block;
      if (block) {
        try {
          return {
            weight: formatUnits(
              await c.balanceOf(wallet, { blockTag: block }),
              dec,
            ),
            basis: "SNAPSHOT",
          };
        } catch (e) {
          this.log.warn(
            `Snapshot read failed, using live balance: ${(e as Error).message}`,
          );
        }
      }
      return {
        weight: formatUnits(await c.balanceOf(wallet), dec),
        basis: "LIVE",
      };
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      throw new BadRequestException(
        "Could not read your voting power right now — try again shortly",
      );
    } finally {
      p.destroy();
    }
  }
}
