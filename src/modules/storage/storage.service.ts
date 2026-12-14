import {
  Injectable,
  BadRequestException,
  ForbiddenException,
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
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v4 as uuidv4 } from "uuid";
import { PrismaService } from "../../prisma/prisma.service";

/** Content types accepted for upload, with the extension the stored object gets and the largest size allowed. */
const UPLOAD_TYPES: Record<string, { ext: string; maxMb: number }> = {
  "image/jpeg": { ext: "jpg", maxMb: 10 },
  "image/png": { ext: "png", maxMb: 10 },
  "image/webp": { ext: "webp", maxMb: 10 },
  "image/gif": { ext: "gif", maxMb: 10 },
  "application/pdf": { ext: "pdf", maxMb: 50 },
  "video/mp4": { ext: "mp4", maxMb: 100 },
  "video/webm": { ext: "webm", maxMb: 100 },
  "audio/webm": { ext: "weba", maxMb: 25 },
  "audio/mpeg": { ext: "mp3", maxMb: 25 },
  "audio/mp4": { ext: "m4a", maxMb: 25 },
  "audio/ogg": { ext: "ogg", maxMb: 25 },
};

/** Prefixes the server writes itself; clients may not upload into them. */
const RESERVED_PREFIXES = ["exports", "form-submissions"];

/** Prefixes holding personal files: only the owner (or an admin) may get a download link. */
const PRIVATE_PREFIXES = ["resumes", "exports", "form-submissions"];

/** One or two lowercase path segments, e.g. `avatars` or `projects/gallery`. */
const FOLDER_RE = /^[a-z0-9][a-z0-9-]{0,62}(\/[a-z0-9][a-z0-9-]{0,62})?$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StorageActor {
  sub: string;
  role: string;
}

interface PresignedUploadResult {
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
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

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    const accessKeyId = this.configService.get<string>("S3_ACCESS_KEY_ID");
    const secretAccessKey = this.configService.get<string>(
      "S3_SECRET_ACCESS_KEY",
    );
    this.bucketName = this.configService.get<string>(
      "S3_BUCKET",
      "web3broadcast-media",
    );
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

  /** Validates a client-chosen folder and scopes it to the uploader: `<folder>/<userId>`. */
  userFolder(folder: string, userId: string): string {
    const f = (folder ?? "")
      .trim()
      .toLowerCase()
      .replace(/^\/+|\/+$/g, "");
    if (!FOLDER_RE.test(f)) {
      throw new BadRequestException(
        "folder must be one or two lowercase segments (letters, digits, hyphens)",
      );
    }
    if (RESERVED_PREFIXES.includes(f.split("/")[0])) {
      throw new ForbiddenException("This folder is reserved");
    }
    return `${f}/${userId}`;
  }

  async getPresignedUploadUrl(
    folder: string,
    _filename: string,
    contentType: string,
    size: number,
    maxSizeMb?: number,
  ): Promise<PresignedUploadResult> {
    const type = UPLOAD_TYPES[contentType];
    if (!type) {
      throw new BadRequestException(`File type ${contentType} is not allowed`);
    }

    // The caller may ask for a smaller limit, never a larger one.
    const limitMb = Math.min(
      type.maxMb,
      maxSizeMb && maxSizeMb > 0 ? maxSizeMb : type.maxMb,
    );
    if (!Number.isInteger(size) || size <= 0) {
      throw new BadRequestException("size must be the file size in bytes");
    }
    if (size > limitMb * 1024 * 1024) {
      throw new BadRequestException(`File is larger than ${limitMb} MB`);
    }

    // The extension comes from the signed content type, never from the client's filename.
    const key = `${folder}/${uuidv4()}.${type.ext}`;
    const expiresIn = 3600;

    // R2 has no presigned POST; signing type and size makes R2 enforce both.
    const uploadUrl = await getSignedUrl(
      this.getClient(),
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        ContentType: contentType,
        ContentLength: size,
      }),
      {
        expiresIn,
        signableHeaders: new Set(["content-type", "content-length"]),
      },
    );

    return {
      uploadUrl,
      method: "PUT",
      headers: { "Content-Type": contentType },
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

  /** Owner of a client upload key (`<folder>/<userId>/<uuid>.<ext>` or `<a>/<b>/<userId>/...`), if it has one. */
  private keyOwner(key: string): string | null {
    const parts = key.split("/");
    if (parts.length < 3) return null;
    const owner = parts[parts.length - 2];
    return UUID_RE.test(owner) ? owner : null;
  }

  /** Whether a client upload key belongs to this user. */
  isOwnedKey(key: string, userId: string): boolean {
    return this.keyOwner(key) === userId;
  }

  /** Rejects keys that could escape their prefix or are otherwise malformed. */
  private cleanKey(key: string): string {
    const k = (key ?? "").trim();
    if (
      !k ||
      k.startsWith("/") ||
      k.includes("..") ||
      k.includes("//") ||
      k.includes("\\") ||
      [...k].some((c) => c.charCodeAt(0) < 0x20)
    ) {
      throw new BadRequestException("Invalid storage key");
    }
    return k;
  }

  /** Only the uploader or an admin may delete a file. Older keys without an owner segment are admin-only. */
  async deleteOwnedFile(key: string, actor: StorageActor): Promise<void> {
    const k = this.cleanKey(key);
    if (actor.role !== "ADMIN") {
      if (RESERVED_PREFIXES.includes(k.split("/")[0])) {
        throw new ForbiddenException("You can't delete this file");
      }
      if (this.keyOwner(k) !== actor.sub) {
        throw new ForbiddenException("You can't delete this file");
      }
    }
    await this.deleteFile(k);
  }

  /** Download link for a key. Personal files (resumes, exports, form submissions) need the owner or an admin. */
  async getAuthorizedDownloadUrl(
    key: string,
    actor: StorageActor,
  ): Promise<string> {
    const k = this.cleanKey(key);
    const prefix = k.split("/")[0];
    if (actor.role !== "ADMIN" && PRIVATE_PREFIXES.includes(prefix)) {
      let allowed = false;
      if (prefix === "form-submissions") {
        const formId = k.split("/")[1];
        if (formId && UUID_RE.test(formId)) {
          const form = await this.prisma.form.findUnique({
            where: { id: formId },
            select: { ownerId: true },
          });
          allowed = form?.ownerId === actor.sub;
        }
      } else {
        allowed = this.keyOwner(k) === actor.sub;
      }
      if (!allowed) throw new ForbiddenException("You can't access this file");
    }
    return this.getPresignedDownloadUrl(k, 600);
  }

  async deleteFile(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });
    await this.getClient().send(command);
  }

  /** Base that stored keys are served from, or null when no public domain is configured. */
  getPublicBaseUrl(): string | null {
    return this.cdnBaseUrl || null;
  }

  getPublicUrl(key: string): string {
    if (this.cdnBaseUrl) return `${this.cdnBaseUrl}/${key}`;
    return `${this.endpoint}/${this.bucketName}/${key}`;
  }
}
