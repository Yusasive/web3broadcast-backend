import { Controller, Get, Post, Delete, Body, Query } from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
} from "@nestjs/swagger";
import { StorageService } from "./storage.service";
import { Auth, CurrentUser, Public } from "../../common/decorators";
import { JwtPayload } from "../../common/guards";
import { PresignedUploadDto, PresignedDownloadDto, DeleteFileDto } from "./dto";

@ApiTags("Storage")
@Controller("storage")
@Auth()
@ApiUnauthorizedResponse({
  description: "Unauthorized — access token required",
})
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Get("config")
  @Public()
  @ApiOperation({
    summary: "Public base URL for stored files",
    description:
      "Stored files are referenced by key (e.g. `avatars/abc.png`). Render them at `${publicBaseUrl}/${key}`. " +
      "`publicBaseUrl` is null when no public domain is configured (CDN_BASE_URL), in which case files are not publicly viewable.",
  })
  @ApiOkResponse({
    schema: { example: { publicBaseUrl: "https://media.example.com" } },
  })
  getConfig() {
    return { publicBaseUrl: this.storageService.getPublicBaseUrl() };
  }

  @Post("presigned-upload")
  @ApiOperation({
    summary: "Get pre-signed upload URL",
    description:
      "Returns a pre-signed URL for uploading a file straight to storage. Send the file as the raw request body " +
      "with `fetch(uploadUrl, { method: 'PUT', headers, body: file })`, using the returned `headers` exactly. " +
      "Do not use a FormData POST: R2 rejects it with 501. `size` must equal the file's size in bytes. " +
      "The URL expires after 1 hour.",
  })
  @ApiOkResponse({
    description: "Pre-signed upload URL returned",
    schema: {
      example: {
        uploadUrl: "https://s3.example.com/bucket/key?X-Amz-Signature=...",
        method: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        key: "avatars/3f2c....jpg",
        expiresIn: 3600,
        publicUrl: "https://media.example.com/avatars/3f2c....jpg",
      },
    },
  })
  @ApiBadRequestResponse({
    description: "Validation error — invalid folder, filename, or content type",
  })
  async getPresignedUpload(
    @Body() data: PresignedUploadDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<any> {
    return this.storageService.getPresignedUploadUrl(
      this.storageService.userFolder(data.folder, user.sub),
      data.filename,
      data.contentType,
      data.size,
      data.maxSizeMb,
    );
  }

  @Get("presigned-download")
  @ApiOperation({
    summary: "Get pre-signed download URL",
    description:
      "Generates a short-lived pre-signed URL for a stored file. Personal files (resumes, exports, form submissions) are only available to their owner or an admin. The URL expires after 10 minutes.",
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
  async getPresignedDownload(
    @Query() query: PresignedDownloadDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const url = await this.storageService.getAuthorizedDownloadUrl(
      query.key,
      user,
    );
    return { url };
  }

  @Delete()
  @ApiOperation({
    summary: "Delete a file from storage",
    description:
      "Permanently removes a file you uploaded (admins may remove any file). Use with caution — this action is irreversible.",
  })
  @ApiOkResponse({
    description: "File deleted successfully",
    schema: { example: { message: "File deleted" } },
  })
  @ApiBadRequestResponse({
    description: "Validation error — invalid storage key",
  })
  async deleteFile(
    @Body() data: DeleteFileDto,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.storageService.deleteOwnedFile(data.key, user);
    return { message: "File deleted" };
  }
}
