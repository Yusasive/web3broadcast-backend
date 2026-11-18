import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import { ApiHeader, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { Public } from "../../common/decorators";
import {
  DraftWalletNonceQueryDto,
  SaveDraftDto,
  SubmitDraftDto,
  UploadUrlDto,
  VerifyDraftWalletDto,
} from "./dto/forms.dto";
import { PublicFormsService } from "./public-forms.service";

const TOKEN = "x-draft-token";

@ApiTags("Public · Forms, Bounties & Votes")
@Controller("public/forms")
@Public()
@ApiHeader({
  name: "x-draft-token",
  required: false,
  description:
    "Draft token returned by POST /public/forms/:slug/draft. Required on /drafts/* endpoints.",
})
export class PublicFormsController {
  constructor(private readonly svc: PublicFormsService) {}

  @Get("drafts/:id")
  @ApiOperation({
    summary: "Restore saved answers after a refresh",
    description: `Draft token in the ${TOKEN} header.`,
  })
  get(@Param("id", ParseUUIDPipe) id: string, @Headers(TOKEN) t?: string) {
    return this.svc.getDraft(id, t);
  }

  @Put("drafts/:id")
  @ApiOperation({
    summary: "Autosave answers as the visitor types (works before sign-in)",
  })
  save(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveDraftDto,
    @Headers(TOKEN) t?: string,
  ) {
    return this.svc.saveDraft(id, t, dto);
  }

  @Post("drafts/:id/upload-url")
  @ApiOperation({
    summary:
      "Presigned upload for a file field (proof / attachment); put the returned key in the answer",
  })
  upload(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UploadUrlDto,
    @Headers(TOKEN) t?: string,
  ) {
    return this.svc.uploadUrl(id, t, dto);
  }

  @Get("drafts/:id/wallet-nonce")
  @ApiOperation({
    summary: "Weighted proposals: message to sign to prove wallet ownership",
  })
  govNonce(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: DraftWalletNonceQueryDto,
    @Headers(TOKEN) t?: string,
  ) {
    return this.svc.govNonce(id, t, q.walletAddress);
  }

  @Post("drafts/:id/verify-wallet")
  @ApiOperation({
    summary:
      "Verify the signature; returns the voting weight the wallet will carry",
  })
  govVerify(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: VerifyDraftWalletDto,
    @Headers(TOKEN) t?: string,
  ) {
    return this.svc.govVerify(id, t, dto);
  }

  @Post("drafts/:id/submit")
  @ApiOperation({
    summary: "Submit report / Submit vote / Submit",
    description:
      "Signed-in users submit directly; guests send `account`. Field errors come back as { errors: {fieldId: message} }. One response per account (and wallet for votes/bounties).",
  })
  submit(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SubmitDraftDto,
    @Headers(TOKEN) t?: string,
    @Headers("authorization") auth?: string,
  ) {
    return this.svc.submit(id, t, dto, auth);
  }

  @Get(":slug")
  @ApiOperation({
    summary: "Public page for a general form, bounty or governance proposal",
    description:
      "Send the Bearer token when signed in to get `me` (prefill, already-submitted).",
  })
  landing(
    @Param("slug") slug: string,
    @Headers("authorization") auth?: string,
  ) {
    return this.svc.landing(slug, auth);
  }

  @Post(":slug/draft")
  @ApiOperation({
    summary:
      "Start a draft (call on first keystroke); returns the draft token to keep client-side",
  })
  draft(@Param("slug") slug: string, @Req() req: Request) {
    return this.svc.createDraft(slug, req.ip);
  }
}
