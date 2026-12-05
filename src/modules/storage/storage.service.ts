import {
  Injectable,
  BadRequestException,
  Logger,
  InternalServerErrorException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  S3Client,
  GetObjectCommand,
  DeleteObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v4 as uuidv4 } from "uuid";

interface PresignedUploadResult {
  uploadUrl: string;
  fields: Record<string, string>;
  key: string;
  expiresIn: number;
  /** Where the file will be readable once uploaded (needs CDN_BASE_URL for browser access). */
  publicUrl: string;
}

@Injectable()
export class StorageService {
  private s3Client: S3Client | null = null;
  private bucketName: string;
  private endpoint: string;
  private cdnBaseUrl: string;
  private readonly logger = new Logger(StorageService.name);

  constructor(private configService: ConfigService) {
    const accessKeyId = this.configService.get<string>("S3_ACCESS_KEY_ID");
    const secretAccessKey = this.configService.get<string>(
      "S3_SECRET_ACCESS_KEY",
    );
    this.bucketName = this.configService.get<string>(
      "S3_BUCKET",
      "web3broadcast-media",
    );
    // The client uses path-style addressing, which appends the bucket itself. If the configured
    // endpoint already ends with the bucket (e.g. .../web3broadcast-media), strip it, otherwise
    // requests go to .../bucket/bucket/... and fail with 400.
    this.endpoint = this.normalizeEndpoint(
      this.configService.get<string>("S3_ENDPOINT", ""),
      this.bucketName,
    );
    this.cdnBaseUrl = this.configService
      .get<string>("CDN_BASE_URL", "")
      .trim()
      .replace(/\/+$/, "");

    if (
      this.configService.get<string>("NODE_ENV") === "production" &&
      !this.cdnBaseUrl
    ) {
      this.logger.warn(
        "CDN_BASE_URL is not set — uploaded files will not be publicly viewable (R2's S3 API address is private). Set it to the bucket's public domain.",
      );
    }

    if (!accessKeyId || !secretAccessKey) {
      this.logger.warn(
        "S3 credentials not configured — storage operations will be unavailable",
      );
      return;
    }

    this.s3Client = new S3Client({
      region: this.configService.get<string>("S3_REGION", "auto"),
      endpoint: this.endpoint || undefined,
      forcePathStyle: true,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  private normalizeEndpoint(raw: string, bucket: string): string {
    let e = raw.trim().replace(/\/+$/, "");
    const suffix = `/${bucket}`;
    while (e.endsWith(suffix))
      e = e.slice(0, -suffix.length).replace(/\/+$/, "");
    return e;
  }

  private getClient(): S3Client {
    if (!this.s3Client) {
      throw new InternalServerErrorException(
        "Storage service is not configured",
      );
    }
    return this.s3Client;
  }

  async getPresignedUploadUrl(
    folder: string,
    filename: string,
    contentType: string,
    maxSizeMb: number = 5,
  ): Promise<PresignedUploadResult> {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "application/pdf",
      "video/mp4",
      "video/webm",
      "audio/webm",
      "audio/mpeg",
      "audio/mp4",
      "audio/ogg",
    ];
    if (!allowedTypes.includes(contentType)) {
      throw new BadRequestException(`File type ${contentType} is not allowed`);
    }

    const ext = filename.split(".").pop() || "";
    const key = `${folder}/${uuidv4()}.${ext}`;
    const expiresIn = 3600;
    const maxBytes = maxSizeMb * 1024 * 1024;

    const { url, fields } = await createPresignedPost(this.getClient(), {
      Bucket: this.bucketName,
      Key: key,
      Conditions: [
        ["content-length-range", 0, maxBytes],
        ["eq", "$Content-Type", contentType],
      ],
      Fields: { "Content-Type": contentType },
      Expires: expiresIn,
    });

    return {
      uploadUrl: url,
      fields,
      key,
      expiresIn,
      publicUrl: this.getPublicUrl(key),
    };
  }

  async getPresignedDownloadUrl(
    key: string,
    expiresIn: number = 3600,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });
    return getSignedUrl(this.getClient(), command, { expiresIn });
  }

  /** Stores a file the server built itself (for example a data export). */
  async uploadBuffer(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.getClient().send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async deleteFile(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });
    await this.getClient().send(command);
  }

  /**
   * Public URL of a stored file. With CDN_BASE_URL set (the bucket's public r2.dev address or a
   * custom domain, which already points at the bucket root) it is `<CDN_BASE_URL>/<key>`.
   * Otherwise it falls back to the S3 API address, which is NOT publicly readable on R2.
   */
  /** Base that stored keys are served from, or null when no public domain is configured. */
  getPublicBaseUrl(): string | null {
    return this.cdnBaseUrl || null;
  }

  getPublicUrl(key: string): string {
    if (this.cdnBaseUrl) return `${this.cdnBaseUrl}/${key}`;
    return `${this.endpoint}/${this.bucketName}/${key}`;
  }
}
