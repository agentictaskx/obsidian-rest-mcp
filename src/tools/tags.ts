import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ObsidianClient } from "../client.js";
import { GetTagsSchema } from "../types.js";

export function registerTagsTools(server: McpServer, client: ObsidianClient): void {
  server.tool(
    "get_tags",
    "Get all tags used across the Obsidian vault with their usage counts.",
    GetTagsSchema.shape,
    async () => {
      try {
        const response = await client.getTags();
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
