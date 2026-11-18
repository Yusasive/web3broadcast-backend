import { isSolanaAddress } from "../individual-settings/solana.util";
import { chainByKey } from "./sender-chains";

// TON: user-friendly (EQ/UQ/kQ/0Q + 46 base64url chars) or raw `workchain:hex64`.
const TON_RE = /^(?:(?:EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}|-?[01]:[0-9a-fA-F]{64})$/;
const TRON_RE = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

/**
 * Validates an address for a chain and returns its canonical form
 * (EVM lowercased; Solana/TRON are case-sensitive), or null if invalid.
 * TRON is checked by format only (no base58check checksum).
 */
export function validateAddress(
  chainKey: string,
  address: string,
): string | null {
  const a = (address ?? "").trim();
  switch (chainByKey(chainKey)?.family) {
    case "EVM":
      return /^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : null;
    case "SOLANA":
      return !a.startsWith("0x") && isSolanaAddress(a) ? a : null;
    case "TON":
      return TON_RE.test(a) ? a : null;
    case "TRON":
      return TRON_RE.test(a) ? a : null;
    default:
      return null;
  }
}
