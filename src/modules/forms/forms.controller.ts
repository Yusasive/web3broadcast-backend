import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Auth, CurrentUser, UserRole } from "../../common/decorators";
import {
  CreateFormDto,
  FormsQueryDto,
  PublishToggleDto,
  SlugCheckDto,
  UpdateFormDto,
} from "./dto/forms.dto";
import { FormsService } from "./forms.service";

@ApiTags("Forms & Quizzes")
@Controller("forms")
@Auth(UserRole.PROJECT_OWNER, UserRole.PUBLISHER, UserRole.ADMIN)
export class FormsController {
  constructor(private readonly forms: FormsService) {}

  @Get()
  @ApiOperation({
    summary: "My Forms: search, type/status filters, sort and tab counts",
    description:
      "Items carry the per-type stat pair (e.g. Submissions/Approved, Votes/Quorum, Participants/Avg score, Responses/Fields).",
  })
  list(@CurrentUser("sub") userId: string, @Query() q: FormsQueryDto) {
    return this.forms.list(userId, q);
  }

  @Post()
  @ApiOperation({
    summary: "Step 1 (Type): create a draft of the chosen type",
    description:
      "Pre-fills the type's defaults (quiz passing score 60, governance quorum 65% + Yes/No, bounty's four standard fields and severity tiers).",
  })
  create(@CurrentUser("sub") userId: string, @Body() dto: CreateFormDto) {
    return this.forms.create(userId, dto);
  }

  @Get("slug-available")
  @ApiOperation({ summary: "Slug availability check (web3bc.com/<slug>)" })
  slug(
    @CurrentUser("sub") userId: string,
    @Query() q: SlugCheckDto,
    @Query("formId") formId?: string,
  ) {
    return this.forms.slugAvailable(userId, q.slug, formId);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Form detail (the modal) and wizard state for editing",
  })
  detail(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.forms.detail(userId, id);
  }

  @Patch(":id")
  @ApiOperation({
    summary:
      "Steps 2–4: save basics, fields/questions, type settings, reward, protection, social tasks",
    description:
      "Partial; also serves 'Save as draft'. The slug is derived from the title until set explicitly.",
  })
  update(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateFormDto,
  ) {
    return this.forms.update(userId, id, dto);
  }

  @Get(":id/review")
  @ApiOperation({
    summary:
      "Step 5 (Review & Publish): summary plus anything blocking publish",
  })
  review(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.forms.review(userId, id);
  }

  @Post(":id/publish")
  @ApiOperation({ summary: "Publish / unpublish (the Published toggle)" })
  publish(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: PublishToggleDto,
  ) {
    return this.forms.setPublished(userId, id, dto.published);
  }

  @Post(":id/duplicate")
  @ApiOperation({ summary: "Duplicate as a new draft" })
  duplicate(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.forms.duplicate(userId, id);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete (soft)" })
  remove(
    @CurrentUser("sub") userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.forms.remove(userId, id);
  }
}
