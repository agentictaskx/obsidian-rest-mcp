import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ObsidianClient } from "../client.js";
import { SearchSimpleSchema, SearchAdvancedSchema } from "../types.js";

export function registerSearchTools(server: McpServer, client: ObsidianClient): void {
  // ── search_simple ──
  server.tool(
    "search_simple",
    "Search for text across all files in the Obsidian vault. Returns matching filenames, scores, and context around matches.",
    SearchSimpleSchema.shape,
    async (params) => {
      try {
        const response = await client.searchSimple(params.query, params.context_length);
        const text = await client.handleResponse(response);
        return { content: [{ type: "text", text }] };
      } catch (error: unknown) {
        return {
          isError: true,
          content: [{ type: "text", text: (error as Error).message }],
        };
      }
    }
  );

  // ── search_advanced ──
  server.tool(
    "search_advanced",
    "Advanced search using Dataview DQL or JsonLogic queries. Requires the Dataview plugin for DQL queries.",
    SearchAdvancedSchema.shape,
    async (params) => {
      try {
        const response = await client.searchAdvanced(params.query, params.type);
        const text = await client.handleResponse(response);
        return { content: [{ type: "text", text }] };
      } catch (error: unknown) {
        return {
          isError: true,
          content: [{ type: "text", text: (error as Error).message }],
        };
      }
    }
  );
}
