import { Controller, Get, Query } from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiQuery,
} from "@nestjs/swagger";
import { SearchService, SearchResult } from "./search.service";
import { Public } from "../../common/decorators";

@ApiTags("Search")
@Controller("search")
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @Public()
  @ApiOperation({
    summary: "Global search",
    description:
      "Searches across all content types (articles, jobs, airdrops, ambassador programs, projects, research papers) and returns ranked results. Use the 'types' parameter to narrow results to specific entity types.",
  })
  @ApiQuery({ name: "q", required: true, description: "Search query string" })
  @ApiQuery({
    name: "types",
    required: false,
    description:
      "Comma-separated list of entity types to search. Defaults to all types.",
    example: "articles,jobs,airdrops",
  })
  @ApiQuery({
    name: "page",
    required: false,
    description: "Page number (1-based). Defaults to 1.",
    example: 1,
  })
  @ApiQuery({
    name: "limit",
    required: false,
    description: "Results per page. Defaults to 10.",
    example: 10,
  })
  @ApiOkResponse({
    description: "Search results returned",
    schema: {
      example: {
        data: [
          { type: "article", id: "uuid", title: "DeFi Explained", score: 0.95 },
        ],
        total: 42,
      },
    },
  })
  async globalSearch(
    @Query("q") query: string,
    @Query("types") types?: string,
    @Query("page") page?: number,
    @Query("limit") limit?: number,
  ): Promise<{ data: SearchResult[]; total: number }> {
    const searchTypes = types ? types.split(",") : undefined;
    return this.searchService.globalSearch(
      query,
      searchTypes,
      page || 1,
      limit || 10,
    );
  }
}
