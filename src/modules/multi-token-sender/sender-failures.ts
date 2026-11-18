import { FailureCategory } from "@prisma/client";

export const FAILURE_CATEGORIES: FailureCategory[] = [
  "GAS_LIMIT",
  "INVALID_ADDRESS",
  "CONTRACT_REJECTED",
  "NETWORK_TIMEOUT",
  "INSUFFICIENT_BALANCE",
  "OTHER",
];

export type Severity = "SAFE" | "INVESTIGATE" | "FIX" | "TOP_UP";

export interface FailureMeta {
  label: string;
  /** Short blurb on the Failure Reason Breakdown cards. */
  description: string;
  /** Plain-language explanation of a raw error, shown under the error message. */
  explanation: string;
  recommendation: { severity: Severity; text: string };
  /** Whether a plain retry has a realistic chance of working. */
  retryable: boolean;
}

export const FAILURE_META: Record<FailureCategory, FailureMeta> = {
  GAS_LIMIT: {
    label: "Gas Limit Exceeded",
    description:
      "Transaction ran out of gas mid-execution. Retrying with higher gas limit should resolve most of these.",
    explanation:
      "The gas limit set for this transaction was not enough for the EVM to complete execution. The transaction was rolled back and no tokens were transferred.",
    recommendation: {
      severity: "SAFE",
      text: "Safe to retry — increase the gas limit to 1.5× and retry. No tokens were deducted from the sender.",
    },
    retryable: true,
  },
  INVALID_ADDRESS: {
    label: "Invalid Address",
    description:
      "Address format is wrong or the wallet has been flagged as inactive on-chain. These require manual correction.",
    explanation:
      "The recipient address is malformed or cannot receive this asset on the selected network.",
    recommendation: {
      severity: "FIX",
      text: "Correct the address before retrying, or dismiss the wallet — retrying as-is will fail again and waste gas.",
    },
    retryable: false,
  },
  CONTRACT_REJECTED: {
    label: "Contract Rejected",
    description:
      "The receiving contract rejected the transfer. May require allowance approval or different token standard.",
    explanation:
      "The destination smart contract reverted the transaction. This may be due to transfer restrictions, allowance issues, or contract-specific logic.",
    recommendation: {
      severity: "INVESTIGATE",
      text: "Investigate before retrying — check if the receiving contract requires an allowance approval or supports the token standard being sent.",
    },
    retryable: false,
  },
  NETWORK_TIMEOUT: {
    label: "Network Timeout",
    description:
      "Transaction dropped from the mempool due to network congestion. Safe to retry — no tokens were deducted.",
    explanation:
      "The transaction was dropped or never confirmed because of network congestion. No tokens were transferred.",
    recommendation: {
      severity: "SAFE",
      text: "Safe to retry — preferably when the network is less congested. No tokens were deducted from the sender.",
    },
    retryable: true,
  },
  INSUFFICIENT_BALANCE: {
    label: "Insufficient Balance",
    description:
      "Sender wallet ran short during batch processing. Top up balance before retrying this wallet.",
    explanation:
      "The sending wallet did not have enough funds (tokens or gas) to complete this transfer.",
    recommendation: {
      severity: "TOP_UP",
      text: "Top up the sender wallet (tokens and native gas coin) before retrying.",
    },
    retryable: true,
  },
  OTHER: {
    label: "Other",
    description: "Failures that do not match a known category.",
    explanation:
      "The transfer failed for a reason that could not be classified.",
    recommendation: {
      severity: "INVESTIGATE",
      text: "Review the error message before retrying.",
    },
    retryable: true,
  },
};

/** Best-effort classification of a raw wallet/RPC error message. */
export function classifyFailure(error?: string | null): FailureCategory {
  const e = (error ?? "").toLowerCase();
  if (!e) return "OTHER";
  if (
    /insufficient (funds|balance)|exceeds balance|not enough (funds|balance)/.test(
      e,
    )
  ) {
    return "INSUFFICIENT_BALANCE";
  }
  if (
    /out of gas|gas limit|intrinsic gas|gas required exceeds|gas too low|exceeds block gas/.test(
      e,
    )
  ) {
    return "GAS_LIMIT";
  }
  if (
    /time ?out|timed out|dropped|mempool|congest|etimedout|replacement transaction underpriced/.test(
      e,
    )
  ) {
    return "NETWORK_TIMEOUT";
  }
  if (
    /invalid (address|recipient)|bad address|not a valid address|malformed address|inactive|checksum/.test(
      e,
    )
  ) {
    return "INVALID_ADDRESS";
  }
  if (
    /revert|rejected|allowance|not allowed|denied|forbidden|restricted/.test(e)
  ) {
    return "CONTRACT_REJECTED";
  }
  return "OTHER";
}
