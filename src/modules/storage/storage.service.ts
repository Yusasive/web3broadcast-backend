import { Injectable, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { v4 as uuidv4 } from "uuid";

interface PresignedUploadResult {
  uploadUrl: string;
  key: string;
  expiresIn: number;
}

@Injectable()
export class StorageService {
  private s3Client: S3Client;
  private bucketName: string;

  constructor(private configService: ConfigService) {
    const accessKeyId = this.configService.get<string>("S3_ACCESS_KEY_ID");
    const secretAccessKey = this.configService.get<string>(
      "S3_SECRET_ACCESS_KEY",
    );
    const endpoint = this.configService.get<string>("S3_ENDPOINT");

    if (!accessKeyId || !secretAccessKey) {
      throw new Error(
        "AWS S3 credentials (S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY) are not configured",
      );
    }

    this.s3Client = new S3Client({
      region: this.configService.get<string>("S3_REGION", "auto"),
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
    this.bucketName = this.configService.get<string>(
      "S3_BUCKET",
      "web3broadcast-media",
    );
  }

  async getPresignedUploadUrl(
    folder: string,
    filename: string,
    contentType: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _maxSizeMb: number = 5,
  ): Promise<PresignedUploadResult> {
    // Validate content type
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "application/pdf",
      "video/mp4",
      "video/webm",
    ];
    if (!allowedTypes.includes(contentType)) {
      throw new BadRequestException(`File type ${contentType} is not allowed`);
    }

    const ext = filename.split(".").pop() || "";
    const key = `${folder}/${uuidv4()}.${ext}`;
    const expiresIn = 3600; // 1 hour

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, { expiresIn });
    return { uploadUrl, key, expiresIn };
  }

  async getPresignedDownloadUrl(
    key: string,
    expiresIn: number = 3600,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });
    return getSignedUrl(this.s3Client, command, { expiresIn });
  }

  async deleteFile(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });
    await this.s3Client.send(command);
  }

  getPublicUrl(key: string): string {
    const endpoint = this.configService.get<string>("AWS_S3_ENDPOINT", "");
    return `${endpoint}/${this.bucketName}/${key}`;
  }
}
