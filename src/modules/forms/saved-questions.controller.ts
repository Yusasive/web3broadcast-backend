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
  AddToQuizDto,
  BulkSaveDto,
  SavedQuestionDto,
  SavedQuestionsQueryDto,
} from "./dto/saved-questions.dto";
import { SavedQuestionsService } from "./saved-questions.service";

@ApiTags("Forms · Saved Questions")
@Controller("saved-questions")
@Auth(UserRole.PROJECT_OWNER, UserRole.PUBLISHER, UserRole.ADMIN)
export class SavedQuestionsController {
  constructor(private readonly svc: SavedQuestionsService) {}

  @Get("summary")
  @ApiOperation({
    summary:
      "Top cards: saved, most reused topic, avg reuse per question, never used",
  })
  summary(@CurrentUser("sub") u: string) {
    return this.svc.summary(u);
  }

  @Get("topics")
  @ApiOperation({ summary: "Topic options for the create/edit modal" })
  topics(@CurrentUser("sub") u: string) {
    return this.svc.topics(u);
  }

  @Get("quiz-targets")
  @ApiOperation({ summary: "'Add to Quiz' dropdown: your draft quizzes" })
  targets(@CurrentUser("sub") u: string) {
    return this.svc.targets(u);
  }

  @Get()
  @ApiOperation({
    summary:
      "Question cards with search, difficulty/type/usage filters, sort, topic tabs (with counts)",
  })
  list(@CurrentUser("sub") u: string, @Query() q: SavedQuestionsQueryDto) {
    return this.svc.list(u, q);
  }

  @Post()
  @ApiOperation({ summary: "New saved question" })
  create(@CurrentUser("sub") u: string, @Body() dto: SavedQuestionDto) {
    return this.svc.create(u, dto);
  }

  @Post("bulk")
  @ApiOperation({
    summary:
      "Quiz builder: Save / Save all to Saved Questions (duplicates skipped)",
  })
  bulk(@CurrentUser("sub") u: string, @Body() dto: BulkSaveDto) {
    return this.svc.bulk(u, dto.questions);
  }

  @Post("add-to-quiz")
  @ApiOperation({
    summary:
      "Add checked questions (or one via +) to a draft quiz; records usage",
    description:
      "Single Answer questions become typed-answer fields. Questions already in that quiz are skipped.",
  })
  add(@CurrentUser("sub") u: string, @Body() dto: AddToQuizDto) {
    return this.svc.addToQuiz(u, dto);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Edit modal data including 'Used in' (quiz + date)",
  })
  get(@CurrentUser("sub") u: string, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.get(u, id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Save Changes (full question body)" })
  update(
    @CurrentUser("sub") u: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SavedQuestionDto,
  ) {
    return this.svc.update(u, id, dto);
  }

  @Delete(":id")
  @ApiOperation({
    summary: "Delete (quizzes already using it keep their copy)",
  })
  remove(
    @CurrentUser("sub") u: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.svc.remove(u, id);
  }

  @Post(":id/duplicate")
  @ApiOperation({ summary: "Duplicate (copy icon)" })
  dup(@CurrentUser("sub") u: string, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.duplicate(u, id);
  }
}
