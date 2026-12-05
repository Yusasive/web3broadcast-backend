/**
 * Applies the CORS rule browsers need to upload straight to the bucket and read files back.
 *
 *   S3_ENDPOINT=... S3_BUCKET=... S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=... \
 *   CORS_ORIGINS=https://app.example.com,https://example.com \
 *   npx ts-node scripts/r2-cors.ts [--dry-run]
 *
 * The API token must be allowed to edit bucket settings (R2 "Admin" permission).
 */
import {
  S3Client,
  PutBucketCorsCommand,
  GetBucketCorsCommand,
} from "@aws-sdk/client-s3";

const env = (k: string) => process.env[k]?.trim() ?? "";
const bucket = env("S3_BUCKET") || "web3broadcast-media";
const origins = env("CORS_ORIGINS")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
if (!origins.length || origins.includes("*")) {
  console.error(
    "Set CORS_ORIGINS to your real frontend origin(s), comma-separated (no wildcard).",
  );
  process.exit(1);
}

// Same normalisation as StorageService: the bucket is added by path-style addressing.
let endpoint = env("S3_ENDPOINT").replace(/\/+$/, "");
while (endpoint.endsWith(`/${bucket}`))
  endpoint = endpoint.slice(0, -(bucket.length + 1));

const rules = [
  {
    AllowedOrigins: origins,
    AllowedMethods: ["GET", "HEAD", "POST", "PUT"],
    AllowedHeaders: ["*"],
    ExposeHeaders: ["ETag"],
    MaxAgeSeconds: 3600,
  },
];

async function main() {
  console.log(
    `Bucket: ${bucket}\nEndpoint: ${endpoint}\nRules: ${JSON.stringify(rules, null, 2)}`,
  );
  if (process.argv.includes("--dry-run"))
    return console.log("\n(dry run, nothing sent)");
  const s3 = new S3Client({
    region: env("S3_REGION") || "auto",
    endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env("S3_ACCESS_KEY_ID"),
      secretAccessKey: env("S3_SECRET_ACCESS_KEY"),
    },
  });
  await s3.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: { CORSRules: rules },
    }),
  );
  const got = await s3.send(new GetBucketCorsCommand({ Bucket: bucket }));
  console.log(
    `\nApplied. Bucket now has ${got.CORSRules?.length ?? 0} CORS rule(s).`,
  );
}
main().catch((e) => {
  console.error("Failed:", e.message);
  process.exit(1);
});
