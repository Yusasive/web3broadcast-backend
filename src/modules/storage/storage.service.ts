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
}

@Injectable()
export class StorageService {
  private s3Client: S3Client | null = null;
  private bucketName: string;
  private endpoint: string;
  private readonly logger = new Logger(StorageService.name);

  constructor(private configService: ConfigService) {
    const accessKeyId = this.configService.get<string>("S3_ACCESS_KEY_ID");
    const secretAccessKey = this.configService.get<string>(
      "S3_SECRET_ACCESS_KEY",
    );
    this.endpoint = this.configService.get<string>("S3_ENDPOINT", "");
    this.bucketName = this.configService.get<string>(
      "S3_BUCKET",
      "web3broadcast-media",
    );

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

    return { uploadUrl: url, fields, key, expiresIn };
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

  getPublicUrl(key: string): string {
    return `${this.endpoint}/${this.bucketName}/${key}`;
  }
}
