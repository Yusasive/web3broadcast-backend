import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
} from "@nestjs/swagger";
import { StorageService } from "./storage.service";
import { JwtAuthGuard } from "../../common/guards";
import { PresignedUploadDto, PresignedDownloadDto, DeleteFileDto } from "./dto";

@ApiTags("Storage")
@Controller("storage")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Post("presigned-upload")
  @ApiOperation({
    summary: "Get pre-signed upload URL",
    description:
      "Generates a short-lived pre-signed URL that the client can use to upload a file directly to object storage (S3-compatible) without routing through the server. The URL expires after a few minutes.",
  })
  @ApiOkResponse({
    description: "Pre-signed upload URL returned",
    schema: {
      example: {
        uploadUrl: "https://s3.example.com/bucket/key?X-Amz-Signature=...",
        key: "avatars/user-123/profile.jpg",
      },
    },
  })
  @ApiBadRequestResponse({
    description: "Validation error — invalid folder, filename, or content type",
  })
  async getPresignedUpload(@Body() data: PresignedUploadDto): Promise<any> {
    return this.storageService.getPresignedUploadUrl(
      data.folder,
      data.filename,
      data.contentType,
      data.maxSizeMb,
    );
  }

  @Get("presigned-download")
  @ApiOperation({
    summary: "Get pre-signed download URL",
    description:
      "Generates a short-lived pre-signed URL that the client can use to download a private file directly from object storage. The URL expires after a few minutes.",
  })
  @ApiOkResponse({
    description: "Pre-signed download URL returned",
    schema: {
      example: { url: "https://s3.example.com/bucket/key?X-Amz-Signature=..." },
    },
  })
  @ApiBadRequestResponse({
    description: "Validation error — invalid storage key",
  })
  async getPresignedDownload(@Query() query: PresignedDownloadDto) {
    const url = await this.storageService.getPresignedDownloadUrl(query.key);
    return { url };
  }

  @Delete()
  @ApiOperation({
    summary: "Delete a file from storage",
    description:
      "Permanently removes a file from object storage by its storage key. Use with caution — this action is irreversible.",
  })
  @ApiOkResponse({
    description: "File deleted successfully",
    schema: { example: { message: "File deleted" } },
  })
  @ApiBadRequestResponse({
    description: "Validation error — invalid storage key",
  })
  async deleteFile(@Body() data: DeleteFileDto) {
    await this.storageService.deleteFile(data.key);
    return { message: "File deleted" };
  }
}
