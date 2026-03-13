import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { StorageService } from "./storage.service";
import { JwtAuthGuard } from "../../common/guards";

@ApiTags("Storage")
@Controller("storage")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth("access-token")
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Post("presigned-upload")
  @ApiOperation({ summary: "Get pre-signed upload URL" })
  async getPresignedUpload(
    @Body()
    data: {
      folder: string;
      filename: string;
      contentType: string;
      maxSizeMb?: number;
    },
  ): Promise<any> {
    return this.storageService.getPresignedUploadUrl(
      data.folder,
      data.filename,
      data.contentType,
      data.maxSizeMb,
    );
  }

  @Get("presigned-download")
  @ApiOperation({ summary: "Get pre-signed download URL" })
  async getPresignedDownload(@Query("key") key: string) {
    const url = await this.storageService.getPresignedDownloadUrl(key);
    return { url };
  }

  @Delete()
  @ApiOperation({ summary: "Delete a file from storage" })
  async deleteFile(@Body("key") key: string) {
    await this.storageService.deleteFile(key);
    return { message: "File deleted" };
  }
}
