/**
 * The site a wallet signature is for. Included in every message we ask a wallet to sign (as EIP-4361 does with
 * `URI:`), so a signature collected by a look-alike site can't be replayed here and users can see who is asking.
 */
export function signingOrigin(): string {
  const raw = process.env.FRONTEND_URL || "http://localhost:5173";
  try {
    return new URL(raw).origin;
  } catch {
    return raw;
  }
}
