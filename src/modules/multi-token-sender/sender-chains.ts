export type ChainFamily = "EVM" | "SOLANA" | "TRON" | "TON";

export interface SenderChain {
  key: string;
  /** EVM chain id; null for non-EVM chains. */
  chainId: number | null;
  family: ChainFamily;
  name: string;
  nativeSymbol: string;
  /** Env var holding a JSON-RPC URL (EVM only), used for balance and gas estimates. */
  rpcEnv: string | null;
  /** Block explorer transaction URL; `{hash}` is replaced with the tx hash. */
  explorerTx: string;
  /** [moderate, high] gas price in gwei used for the congestion indicator (heuristic). */
  gweiThresholds?: [number, number];
}

export const SENDER_CHAINS: SenderChain[] = [
  {
    key: "ETH",
    gweiThresholds: [25, 60],
    chainId: 1,
    family: "EVM",
    name: "Ethereum",
    nativeSymbol: "ETH",
    rpcEnv: "SENDER_RPC_ETH",
    explorerTx: "https://etherscan.io/tx/{hash}",
  },
  {
    key: "BNB",
    gweiThresholds: [5, 10],
    chainId: 56,
    family: "EVM",
    name: "BNB Chain",
    nativeSymbol: "BNB",
    rpcEnv: "SENDER_RPC_BNB",
    explorerTx: "https://bscscan.com/tx/{hash}",
  },
  {
    key: "SOLANA",
    chainId: null,
    family: "SOLANA",
    name: "Solana",
    nativeSymbol: "SOL",
    rpcEnv: null,
    explorerTx: "https://solscan.io/tx/{hash}",
  },
  {
    key: "BASE",
    gweiThresholds: [0.05, 0.3],
    chainId: 8453,
    family: "EVM",
    name: "Base",
    nativeSymbol: "ETH",
    rpcEnv: "SENDER_RPC_BASE",
    explorerTx: "https://basescan.org/tx/{hash}",
  },
  {
    key: "POLYGON",
    gweiThresholds: [60, 200],
    chainId: 137,
    family: "EVM",
    name: "Polygon",
    nativeSymbol: "MATIC",
    rpcEnv: "SENDER_RPC_POLYGON",
    explorerTx: "https://polygonscan.com/tx/{hash}",
  },
  {
    key: "AVALANCHE",
    gweiThresholds: [30, 80],
    chainId: 43114,
    family: "EVM",
    name: "Avalanche",
    nativeSymbol: "AVAX",
    rpcEnv: "SENDER_RPC_AVALANCHE",
    explorerTx: "https://snowtrace.io/tx/{hash}",
  },
  {
    key: "ARBITRUM",
    gweiThresholds: [0.1, 0.5],
    chainId: 42161,
    family: "EVM",
    name: "Arbitrum",
    nativeSymbol: "ETH",
    rpcEnv: "SENDER_RPC_ARBITRUM",
    explorerTx: "https://arbiscan.io/tx/{hash}",
  },
  {
    key: "TON",
    chainId: null,
    family: "TON",
    name: "TON",
    nativeSymbol: "TON",
    rpcEnv: null,
    explorerTx: "https://tonviewer.com/transaction/{hash}",
  },
  {
    key: "TRON",
    chainId: null,
    family: "TRON",
    name: "TRON",
    nativeSymbol: "TRX",
    rpcEnv: null,
    explorerTx: "https://tronscan.org/#/transaction/{hash}",
  },
];

export const SENDER_CHAIN_KEYS = SENDER_CHAINS.map((c) => c.key);

const ALIASES: Record<string, string> = {
  ETHEREUM: "ETH",
  MAINNET: "ETH",
  BSC: "BNB",
  "BNB CHAIN": "BNB",
  BINANCE: "BNB",
  MATIC: "POLYGON",
  ARB: "ARBITRUM",
  AVAX: "AVALANCHE",
  SOL: "SOLANA",
  TRX: "TRON",
  TONCOIN: "TON",
};

/** Maps free-text blockchain names (airdrop.blockchain etc.) to a chain key. */
export function resolveChainKey(input?: string | null): string | null {
  if (!input) return null;
  const k = input.trim().toUpperCase();
  const key = ALIASES[k] ?? k;
  return SENDER_CHAIN_KEYS.includes(key) ? key : null;
}

export function chainByKey(key: string): SenderChain | undefined {
  return SENDER_CHAINS.find((c) => c.key === key);
}

export function chainByChainId(id?: number | null): SenderChain | undefined {
  return id == null ? undefined : SENDER_CHAINS.find((c) => c.chainId === id);
}
