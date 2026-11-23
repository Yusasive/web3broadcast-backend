import { PrismaClient, Role, AccountStatus } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { randomBytes, randomInt } from "crypto";

const prisma = new PrismaClient();

// Hard-coded demo passwords are only used against a local database. Anywhere else each
// account gets a random password (or SEED_<ROLE>_PASSWORD if you set one), printed once at the end.
const isLocalDb = /@(localhost|127\.0\.0\.1|\[::1\])(:|\/)/.test(
  process.env.DATABASE_URL ?? "",
);
const generated: Record<string, string> = {};

function randomPassword(): string {
  const pick = (chars: string) => chars[randomInt(chars.length)];
  const all =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
  const parts = [
    pick("ABCDEFGHJKLMNPQRSTUVWXYZ"),
    pick("abcdefghijkmnopqrstuvwxyz"),
    pick("23456789"),
    pick("!@#$%^&*"),
  ];
  while (parts.length < 20) parts.push(pick(all));
  return parts.sort(() => randomBytes(1)[0] - 128).join("");
}

function pw(role: string, localDefault: string): string {
  const fromEnv = process.env[`SEED_${role}_PASSWORD`];
  if (fromEnv) return fromEnv;
  if (isLocalDb) return localDefault;
  return (generated[role] = randomPassword());
}

async function main() {
  console.log("🌱 Seeding Web3Broadcast database...\n");
  const existingEmails = new Set(
    (await prisma.user.findMany({ select: { email: true } })).map(
      (u) => u.email,
    ),
  );

  // ── Admin User ──
  const adminPasswordHash = await bcrypt.hash(pw("ADMIN", "Admin@1234"), 12);
  const admin = await prisma.user.upsert({
    where: { email: "admin@web3broadcast.com" },
    update: {},
    create: {
      email: "admin@web3broadcast.com",
      passwordHash: adminPasswordHash,
      role: Role.ADMIN,
      status: AccountStatus.ACTIVE,
      isVerified: true,
      badgeType: "admin",
      profile: {
        create: {
          firstName: "Admin",
          lastName: "User",
          displayName: "Admin",
          bio: "Web3Broadcast Platform Administrator",
        },
      },
    },
  });
  console.log(`✅ Admin user: ${admin.email}`);

  // ── Sample Publisher ──
  const publisherHash = await bcrypt.hash(
    pw("PUBLISHER", "Publisher@1234"),
    12,
  );
  const publisher = await prisma.user.upsert({
    where: { email: "publisher@web3broadcast.com" },
    update: {},
    create: {
      email: "publisher@web3broadcast.com",
      passwordHash: publisherHash,
      role: Role.PUBLISHER,
      status: AccountStatus.ACTIVE,
      isVerified: true,
      badgeType: "publisher",
      profile: {
        create: {
          firstName: "John",
          lastName: "Publisher",
          displayName: "John Publisher",
          bio: "Web3 content creator and blockchain journalist",
        },
      },
    },
  });
  console.log(`✅ Publisher: ${publisher.email}`);

  // ── Sample Project Owner ──
  const ownerHash = await bcrypt.hash(
    pw("PROJECT_OWNER", "ProjectOwner@1234"),
    12,
  );
  const projectOwner = await prisma.user.upsert({
    where: { email: "owner@myproject.com" },
    update: {},
    create: {
      email: "owner@myproject.com",
      passwordHash: ownerHash,
      role: Role.PROJECT_OWNER,
      status: AccountStatus.ACTIVE,
      isVerified: true,
      badgeType: "project_owner",
      profile: {
        create: {
          firstName: "Jane",
          lastName: "Owner",
          displayName: "Jane Owner",
          bio: "Building the future of DeFi",
          projectWebsite: "https://myproject.com",
        },
      },
    },
  });
  console.log(`✅ Project Owner: ${projectOwner.email}`);

  // ── Sample Individual ──
  const individualHash = await bcrypt.hash(
    pw("INDIVIDUAL", "Individual@1234"),
    12,
  );
  const individual = await prisma.user.upsert({
    where: { email: "individual@web3broadcast.com" },
    update: {},
    create: {
      email: "individual@web3broadcast.com",
      passwordHash: individualHash,
      role: Role.INDIVIDUAL,
      status: AccountStatus.ACTIVE,
      isVerified: true,
      badgeType: "individual",
      profile: {
        create: {
          firstName: "Alex",
          lastName: "Reader",
          displayName: "Alex Reader",
          bio: "Web3 enthusiast following the latest projects and news",
        },
      },
    },
  });
  console.log(`✅ Individual: ${individual.email}`);

  // ── Sample Researcher ──
  const researcherHash = await bcrypt.hash(
    pw("RESEARCHER", "Researcher@1234"),
    12,
  );
  const researcher = await prisma.user.upsert({
    where: { email: "researcher@web3broadcast.com" },
    update: {},
    create: {
      email: "researcher@web3broadcast.com",
      passwordHash: researcherHash,
      role: Role.RESEARCHER,
      status: AccountStatus.ACTIVE,
      isVerified: true,
      badgeType: "researcher",
      profile: {
        create: {
          firstName: "Sam",
          lastName: "Researcher",
          displayName: "Sam Researcher",
          bio: "On-chain analyst researching Web3 protocols and ecosystems",
        },
      },
    },
  });
  console.log(`✅ Researcher: ${researcher.email}`);

  // ── Role details ──
  // Profile fields for every role (only filled where still empty, so re-runs never overwrite edits).
  const roleProfiles: Array<{
    userId: string;
    country: string;
    twitter: string;
    bio?: string;
  }> = [
    {
      userId: admin.id,
      country: "Nigeria",
      twitter: "https://x.com/web3broadcast",
    },
    {
      userId: publisher.id,
      country: "United Kingdom",
      twitter: "https://x.com/web3broadcast_pub",
    },
    {
      userId: projectOwner.id,
      country: "United States",
      twitter: "https://x.com/myproject",
    },
    {
      userId: individual.id,
      country: "India",
      twitter: "https://x.com/web3_individual",
    },
    {
      userId: researcher.id,
      country: "Germany",
      twitter: "https://x.com/web3_researcher",
    },
  ];
  for (const rp of roleProfiles) {
    await prisma.userProfile.updateMany({
      where: { userId: rp.userId, country: null },
      data: { country: rp.country },
    });
    await prisma.userProfile.updateMany({
      where: { userId: rp.userId, twitter: null },
      data: { twitter: rp.twitter },
    });
  }
  console.log("✅ Role profile details (country, social links)");

  // Researcher: the research dashboard needs a ResearcherProfile row.
  await prisma.researcherProfile.upsert({
    where: { userId: researcher.id },
    update: {},
    create: {
      userId: researcher.id,
      fullName: "Sam Researcher",
      education: [
        {
          institution: "Technical University of Munich",
          degree: "MSc Computer Science",
          startYear: 2016,
          endYear: 2018,
        },
      ],
      awards: [{ title: "Best Paper — Web3 Research Summit", year: 2024 }],
      workExperience: [
        {
          company: "Chain Analytics Lab",
          role: "On-chain Analyst",
          startYear: 2019,
          current: true,
        },
      ],
    },
  });
  console.log("✅ Researcher profile");

  // Project owner: a listed project to manage.
  await prisma.project.upsert({
    where: { slug: "myproject" },
    update: {},
    create: {
      ownerId: projectOwner.id,
      name: "MyProject",
      slug: "myproject",
      description:
        "A sample Web3 project used to explore the project owner dashboard.",
    },
  });
  console.log("✅ Project owner's project");

  // ── Article Categories ──
  const categories = [
    { name: "DeFi", slug: "defi" },
    { name: "NFTs", slug: "nfts" },
    { name: "Layer 2", slug: "layer-2" },
    { name: "DAOs", slug: "daos" },
    { name: "GameFi", slug: "gamefi" },
    { name: "Security", slug: "security" },
    { name: "Regulation", slug: "regulation" },
    { name: "Infrastructure", slug: "infrastructure" },
    { name: "Project Update", slug: "project-update" },
    { name: "Tokenomics", slug: "tokenomics" },
    { name: "Technology", slug: "technology" },
    { name: "Community", slug: "community" },
    { name: "Announcement", slug: "announcement" },
    { name: "Tutorial", slug: "tutorial" },
    { name: "Blockchain", slug: "blockchain" },
    { name: "AI", slug: "ai" },
  ];

  for (const cat of categories) {
    await prisma.articleCategory.upsert({
      where: { slug: cat.slug },
      update: {},
      create: cat,
    });
  }
  console.log(`✅ Created ${categories.length} article categories`);

  // ── Job Categories ──
  const jobCategories = [
    { name: "Engineering", slug: "engineering" },
    { name: "Design", slug: "design" },
    { name: "Marketing", slug: "marketing" },
    { name: "Community", slug: "community" },
    { name: "Product", slug: "product" },
    { name: "Operations", slug: "operations" },
    { name: "Research", slug: "research" },
  ];

  for (const cat of jobCategories) {
    await prisma.jobCategory.upsert({
      where: { slug: cat.slug },
      update: {},
      create: cat,
    });
  }
  console.log(`✅ Created ${jobCategories.length} job categories`);

  // ── Static Pages ──
  const pages = [
    {
      slug: "about",
      title: "About Us",
      content:
        "<h1>About Web3Broadcast</h1><p>Your trusted source for Web3 news, jobs, and project discovery.</p>",
    },
    {
      slug: "privacy",
      title: "Privacy Policy",
      content:
        "<h1>Privacy Policy</h1><p>We are committed to protecting your data.</p>",
    },
    {
      slug: "terms",
      title: "Terms of Service",
      content:
        "<h1>Terms of Service</h1><p>By using Web3Broadcast, you agree to these terms.</p>",
    },
    {
      slug: "disclaimer",
      title: "Disclaimer",
      content:
        "<h1>Disclaimer</h1><p>Content on Web3Broadcast is for informational purposes only.</p>",
    },
    {
      slug: "dmca",
      title: "DMCA",
      content:
        "<h1>DMCA Policy</h1><p>We respect intellectual property rights.</p>",
    },
  ];

  for (const page of pages) {
    await prisma.staticPage.upsert({
      where: { slug: page.slug },
      update: {},
      create: page,
    });
  }
  console.log(`✅ Created ${pages.length} static pages`);

  // ── Feature Flags ──
  const flags = [
    {
      key: "maintenance_mode",
      value: false,
      description: "Enable maintenance mode — blocks all non-admin access",
    },
    {
      key: "registration_open",
      value: true,
      description: "Allow new user registration",
    },
    {
      key: "article_posting",
      value: true,
      description: "Allow article posting by users",
    },
    {
      key: "job_posting",
      value: true,
      description: "Allow job posting by project owners",
    },
    {
      key: "airdrop_listing",
      value: true,
      description: "Allow airdrop listings",
    },
  ];

  for (const flag of flags) {
    await prisma.featureFlag.upsert({
      where: { key: flag.key },
      update: {},
      create: flag,
    });
  }
  console.log(`✅ Created ${flags.length} feature flags`);

  // ── Languages ──
  const languages = [
    {
      code: "en-US",
      name: "English (US)",
      nativeName: "English",
      isRtl: false,
      isActive: true,
    },
    {
      code: "ar-SA",
      name: "Arabic",
      nativeName: "العربية",
      isRtl: true,
      isActive: true,
    },
    {
      code: "fr-FR",
      name: "French",
      nativeName: "Français",
      isRtl: false,
      isActive: false,
    },
    {
      code: "es-ES",
      name: "Spanish",
      nativeName: "Español",
      isRtl: false,
      isActive: false,
    },
    {
      code: "zh-CN",
      name: "Chinese (Simplified)",
      nativeName: "中文",
      isRtl: false,
      isActive: false,
    },
  ];

  for (const lang of languages) {
    await prisma.language.upsert({
      where: { code: lang.code },
      update: {},
      create: lang,
    });
  }
  console.log(`✅ Created ${languages.length} languages`);

  console.log("\n🎉 Seeding complete!");
  const accounts: Array<[string, string, string]> = [
    ["ADMIN", "Admin", admin.email],
    ["PUBLISHER", "Publisher", publisher.email],
    ["PROJECT_OWNER", "Project Owner", projectOwner.email],
    ["INDIVIDUAL", "Individual", individual.email],
    ["RESEARCHER", "Researcher", researcher.email],
  ];
  console.log("\n📋 Accounts:");
  for (const [key, label, email] of accounts) {
    const pass =
      generated[key] ??
      (isLocalDb
        ? `(local demo password — see seed.ts)`
        : process.env[`SEED_${key}_PASSWORD`]
          ? "(from SEED_" + key + "_PASSWORD)"
          : "");
    const created = !existingEmails.has(email);
    console.log(
      `   ${label.padEnd(14)} ${email}  ${created ? pass : "(already existed — password unchanged)"}`,
    );
  }
  console.log("");
}

main()
  .catch(() => {
    process.stderr.write("Seed failed. Check the output above for details.\n");
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
