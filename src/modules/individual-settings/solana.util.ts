import { createPublicKey, verify } from "crypto";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const MAP = new Map([...ALPHABET].map((c, i) => [c, i]));

export function base58Decode(input: string): Buffer | null {
  if (!input) return null;
  let n = 0n;
  for (const ch of input) {
    const v = MAP.get(ch);
    if (v === undefined) return null;
    n = n * 58n + BigInt(v);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const ch of input) {
    if (ch !== "1") break;
    bytes.unshift(0);
  }
  return Buffer.from(bytes);
}

/** A Solana address is a base58-encoded 32-byte public key. */
export function isSolanaAddress(address: string): boolean {
  const raw = base58Decode(address);
  return !!raw && raw.length === 32;
}

// ASN.1 prefix that wraps a raw 32-byte Ed25519 public key as a SubjectPublicKeyInfo.
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/** Checks an Ed25519 signature (base64 or base58) over the message, from the wallet's address. */
export function verifySolanaSignature(
  address: string,
  message: string,
  signature: string,
): boolean {
  const pub = base58Decode(address);
  if (!pub || pub.length !== 32) return false;
  let sig: Buffer | null =
    /^[A-Za-z0-9+/]+={0,2}$/.test(signature) && signature.length % 4 === 0
      ? Buffer.from(signature, "base64")
      : null;
  if (!sig || sig.length !== 64) sig = base58Decode(signature);
  if (!sig || sig.length !== 64) return false;
  try {
    const key = createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, pub]),
      format: "der",
      type: "spki",
    });
    return verify(null, Buffer.from(message, "utf8"), key, sig);
  } catch {
    return false;
  }
}
