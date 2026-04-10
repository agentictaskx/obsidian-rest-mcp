import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ObsidianClient } from "../client.js";
import { OpenFileSchema } from "../types.js";

export function registerOpenTools(server: McpServer, client: ObsidianClient): void {
  server.tool(
    "open_file",
    "Open a file in the Obsidian UI. Optionally opens in a new pane/tab.",
    OpenFileSchema.shape,
    async (params) => {
      try {
        const response = await client.openFile(params.path, params.new_leaf);
        await client.handleResponse(response);
        return {
          content: [{ type: "text", text: `Opened ${params.path} in Obsidian` }],
        };
      } catch (error: unknown) {
        return {
          isError: true,
          content: [{ type: "text", text: (error as Error).message }],
        };
      }
    }
  );
}
