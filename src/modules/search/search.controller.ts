import { Controller, Get, Query } from "@nestjs/common";
import { ApiTags, ApiOperation } from "@nestjs/swagger";
import { SearchService, SearchResult } from "./search.service";
import { Public } from "../../common/decorators";

@ApiTags("Search")
@Controller("search")
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: "Global search across all content types" })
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
