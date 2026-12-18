import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { buildCsvRow, escapeCsvCell } from "../src/common/utils/csv.util";
import { isPrivateOrReservedIp } from "../src/common/utils/ssrf.util";
import { decryptSecret, encryptSecret } from "../src/common/utils/crypto.util";

describe("CSV Formula Injection & RFC 4180 Escaping", () => {
  it("neutralizes leading formula characters (=, +, -, @, tab)", () => {
    assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
    assert.equal(escapeCsvCell("+1+2"), "'+1+2");
    assert.equal(escapeCsvCell("-2+3"), "'-2+3");
    assert.equal(escapeCsvCell("@SUM(1+1)"), "'@SUM(1+1)");
    assert.equal(escapeCsvCell("\t=1+1"), "'\t=1+1");
  });

  it("escapes commas, quotes, and newlines safely", () => {
    assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
    assert.equal(escapeCsvCell("=1+1,2"), `"'=1+1,2"`);
    assert.equal(
      buildCsvRow(["Alice", "alice@example.com", 42]),
      "Alice,alice@example.com,42",
    );
  });
});

describe("SSRF Private & Reserved IP Protection", () => {
  it("blocks loopback, private RFC1918, CGNAT, and cloud metadata IPv4 addresses", () => {
    assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
    assert.equal(isPrivateOrReservedIp("10.0.0.5"), true);
    assert.equal(isPrivateOrReservedIp("172.16.0.1"), true);
    assert.equal(isPrivateOrReservedIp("192.168.1.1"), true);
    assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
    assert.equal(isPrivateOrReservedIp("100.64.0.1"), true);
    assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  });

  it("blocks IPv6 loopback and ULA/link-local ranges", () => {
    assert.equal(isPrivateOrReservedIp("::1"), true);
    assert.equal(isPrivateOrReservedIp("fc00::1"), true);
    assert.equal(isPrivateOrReservedIp("fe80::1"), true);
  });

  it("allows valid public IPv4 and IPv6 addresses", () => {
    assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
    assert.equal(isPrivateOrReservedIp("1.1.1.1"), false);
    assert.equal(isPrivateOrReservedIp("2606:4700:4700::1111"), false);
  });
});

describe("AES-256-GCM Secret Encryption", () => {
  const secret = "super-secret-32-byte-encryption-key-for-tests";

  it("encrypts and decrypts secrets with unique IVs", () => {
    const a = encryptSecret("my-api-key-123", secret);
    const b = encryptSecret("my-api-key-123", secret);
    assert.ok(a.startsWith("enc:v1:"));
    assert.notEqual(a, b);
    assert.equal(decryptSecret(a, secret), "my-api-key-123");
    assert.equal(decryptSecret(b, secret), "my-api-key-123");
  });

  it("remains backward-compatible with legacy unencrypted values", () => {
    assert.equal(
      decryptSecret("legacy-plaintext-key", secret),
      "legacy-plaintext-key",
    );
  });
});
