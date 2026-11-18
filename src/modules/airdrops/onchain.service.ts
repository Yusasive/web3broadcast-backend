import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

const API = "https://api.etherscan.io/v2/api";
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TX_HASH = /^0x[0-9a-fA-F]{64}$/;
const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const BALANCE_OF = "0x70a08231";
const GAP_MS = 230; // stays under the free tier's 5 requests per second

/** EVM chains by the names owners pick on a campaign. */
const CHAIN_IDS: Record<string, number> = {
  ethereum: 1,
  eth: 1,
  "bnb chain": 56,
  bnb: 56,
  bsc: 56,
  polygon: 137,
  arbitrum: 42161,
  optimism: 10,
  base: 8453,
  avalanche: 43114,
};

export type WalletSnapshot = {
  walletAgeDays: number | null;
  txCount: number | null;
  tokenBalance: number | null;
  staked: number | null;
};

export type ClaimCheck =
  | { ok: true; amount: number }
  | { ok: false; reason: string };

export type ChainConfig = {
  chainId?: number | null;
  blockchain?: string | null;
  tokenContract?: string | null;
  tokenDecimals?: number | null;
  stakingContract?: string | null;
};

/**
 * Reads wallet facts from the Etherscan v2 API (one key covers many EVM chains).
 * Optional: without ETHERSCAN_API_KEY everything here reports "not configured"
 * and the organiser can still enter figures by hand.
 */
@Injectable()
export class OnchainService {
  private readonly log = new Logger(OnchainService.name);
  private readonly key?: string;

  constructor(config: ConfigService) {
    this.key = config.get<string>("ETHERSCAN_API_KEY") || undefined;
  }

  get enabled() {
    return !!this.key;
  }

  chainIdOf(c: ChainConfig): number | null {
    if (c.chainId) return c.chainId;
    return CHAIN_IDS[(c.blockchain ?? "").trim().toLowerCase()] ?? null;
  }

  isEvmAddress(v?: string | null): v is string {
    return !!v && ADDRESS.test(v);
  }

  private sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }

  private async call(chainId: number, params: Record<string, string>) {
    const url = new URL(API);
    for (const [k, v] of Object.entries({
      chainid: String(chainId),
      ...params,
      apikey: this.key!,
    })) {
      url.searchParams.set(k, v);
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Provider returned ${res.status}`);
    const body = (await res.json()) as {
      status?: string;
      message?: string;
      result?: unknown;
      error?: unknown;
    };
    await this.sleep(GAP_MS);
    return body;
  }

  private units(raw: string | bigint, decimals: number): number {
    const v = typeof raw === "bigint" ? raw : BigInt(raw);
    const base = 10n ** BigInt(decimals);
    const whole = Number(v / base);
    const frac = Number(v % base) / Number(base);
    return Math.round((whole + frac) * 1e6) / 1e6;
  }

  /** Wallet age, transaction count and token figures for one address. Fields that fail come back null. */
  async wallet(
    cfg: ChainConfig,
    address: string,
  ): Promise<{ data: WalletSnapshot; errors: string[] }> {
    const data: WalletSnapshot = {
      walletAgeDays: null,
      txCount: null,
      tokenBalance: null,
      staked: null,
    };
    const errors: string[] = [];
    const chain = this.chainIdOf(cfg);
    if (!this.enabled) return { data, errors: ["Provider not configured"] };
    if (!chain)
      return { data, errors: ["Chain is not supported for live lookups"] };
    if (!this.isEvmAddress(address))
      return { data, errors: ["Not an EVM address"] };
    const decimals = cfg.tokenDecimals ?? 18;

    try {
      const n = await this.call(chain, {
        module: "proxy",
        action: "eth_getTransactionCount",
        address,
        tag: "latest",
      });
      if (typeof n.result === "string" && n.result.startsWith("0x"))
        data.txCount = parseInt(n.result, 16);
      else errors.push("txCount");
    } catch (e) {
      errors.push(`txCount: ${(e as Error).message}`);
    }

    try {
      const first = await this.call(chain, {
        module: "account",
        action: "txlist",
        address,
        startblock: "0",
        endblock: "99999999",
        page: "1",
        offset: "1",
        sort: "asc",
      });
      const tx = Array.isArray(first.result)
        ? (first.result[0] as { timeStamp?: string } | undefined)
        : undefined;
      if (tx?.timeStamp)
        data.walletAgeDays = Math.max(
          0,
          Math.floor((Date.now() / 1000 - Number(tx.timeStamp)) / 86400),
        );
      else if (first.message === "No transactions found")
        data.walletAgeDays = 0;
      else errors.push("walletAge");
    } catch (e) {
      errors.push(`walletAge: ${(e as Error).message}`);
    }

    if (this.isEvmAddress(cfg.tokenContract)) {
      try {
        const b = await this.call(chain, {
          module: "account",
          action: "tokenbalance",
          contractaddress: cfg.tokenContract,
          address,
          tag: "latest",
        });
        if (typeof b.result === "string" && /^\d+$/.test(b.result))
          data.tokenBalance = this.units(b.result, decimals);
        else errors.push("tokenBalance");
      } catch (e) {
        errors.push(`tokenBalance: ${(e as Error).message}`);
      }
    }

    if (this.isEvmAddress(cfg.stakingContract)) {
      try {
        const padded = address.slice(2).toLowerCase().padStart(64, "0");
        const s = await this.call(chain, {
          module: "proxy",
          action: "eth_call",
          to: cfg.stakingContract,
          data: `${BALANCE_OF}${padded}`,
          tag: "latest",
        });
        if (typeof s.result === "string" && /^0x[0-9a-fA-F]+$/.test(s.result)) {
          data.staked = this.units(BigInt(s.result), decimals);
        } else errors.push("staked");
      } catch (e) {
        errors.push(`staked: ${(e as Error).message}`);
      }
    }
    return { data, errors };
  }

  /** Confirms that a claim transaction succeeded and paid the token to the participant's wallet. */
  async verifyClaim(
    cfg: ChainConfig,
    wallet: string,
    txHash: string,
  ): Promise<ClaimCheck> {
    const chain = this.chainIdOf(cfg);
    if (!this.enabled) return { ok: false, reason: "NOT_CONFIGURED" };
    if (!chain) return { ok: false, reason: "UNSUPPORTED_CHAIN" };
    if (!TX_HASH.test(txHash)) return { ok: false, reason: "INVALID_HASH" };
    if (!this.isEvmAddress(wallet))
      return { ok: false, reason: "INVALID_WALLET" };

    try {
      const r = await this.call(chain, {
        module: "proxy",
        action: "eth_getTransactionReceipt",
        txhash: txHash,
      });
      const receipt = r.result as {
        status?: string;
        logs?: { address: string; topics: string[]; data: string }[];
      } | null;
      if (!receipt) return { ok: false, reason: "TX_NOT_FOUND" };
      if (receipt.status !== "0x1") return { ok: false, reason: "TX_FAILED" };
      if (!this.isEvmAddress(cfg.tokenContract)) return { ok: true, amount: 0 };

      const to = `0x${wallet.slice(2).toLowerCase().padStart(64, "0")}`;
      const transfers = (receipt.logs ?? []).filter(
        (l) =>
          l.address.toLowerCase() === cfg.tokenContract!.toLowerCase() &&
          l.topics[0]?.toLowerCase() === TRANSFER_TOPIC &&
          l.topics[2]?.toLowerCase() === to,
      );
      if (!transfers.length)
        return { ok: false, reason: "NO_TRANSFER_TO_WALLET" };
      const total = transfers.reduce((n, l) => n + BigInt(l.data), 0n);
      return { ok: true, amount: this.units(total, cfg.tokenDecimals ?? 18) };
    } catch (e) {
      this.log.warn(`verifyClaim failed: ${(e as Error).message}`);
      return { ok: false, reason: "PROVIDER_ERROR" };
    }
  }
}
