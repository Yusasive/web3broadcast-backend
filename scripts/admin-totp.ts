import { PrismaClient, Role } from "@prisma/client";
import * as OTPAuth from "otpauth";

const email = (process.argv[2] ?? "admin@web3broadcast.com")
  .toLowerCase()
  .trim();
const force = process.argv.includes("--force");

async function main() {
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        role: true,
        totpEnabled: true,
        totpSecret: true,
      },
    });
    if (!user) {
      console.error(`User not found: ${email}`);
      process.exit(1);
    }
    if (user.role !== Role.ADMIN) {
      console.error(`User ${email} has role ${user.role}, expected ADMIN`);
      process.exit(1);
    }
    if (user.totpEnabled && user.totpSecret && !force) {
      const existing = new OTPAuth.TOTP({
        issuer: "Web3Broadcast",
        label: user.email,
        algorithm: "SHA1",
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(user.totpSecret),
      });
      console.log(`TOTP is already enabled for ${user.email}.`);
      console.log(`Secret: ${user.totpSecret}`);
      console.log(`URI:    ${existing.toString()}`);
      console.log(`Pass --force to rotate the secret.`);
      return;
    }

    const totp = new OTPAuth.TOTP({
      issuer: "Web3Broadcast",
      label: user.email,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: new OTPAuth.Secret(),
    });

    await prisma.user.update({
      where: { id: user.id },
      data: {
        totpSecret: totp.secret.base32,
        totpEnabled: true,
      },
    });

    console.log(`TOTP enabled for ${user.email}`);
    console.log(`Secret: ${totp.secret.base32}`);
    console.log(`URI:    ${totp.toString()}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("Failed:", e.message);
  process.exit(1);
});
