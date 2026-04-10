import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ObsidianClient } from "./client.js";
import { registerVaultTools } from "./tools/vault.js";
import { registerSearchTools } from "./tools/search.js";
import { registerTagsTools } from "./tools/tags.js";
import { registerOpenTools } from "./tools/open.js";
import { registerCommandsTools } from "./tools/commands.js";
import { registerPeriodicTools } from "./tools/periodic.js";
import { registerActiveFileTools } from "./tools/active-file.js";

// ── Validate required environment variables ──

const apiKey = process.env.OBSIDIAN_API_KEY;
if (!apiKey) {
  console.error(
    "FATAL: OBSIDIAN_API_KEY environment variable is required.\n" +
      "Set it to the API key from Obsidian's Local REST API plugin settings."
  );
  process.exit(1);
}

const apiUrl = process.env.OBSIDIAN_API_URL;
if (!apiUrl) {
  console.error(
    "FATAL: OBSIDIAN_API_URL environment variable is required.\n" +
      "Typically: https://localhost:27124"
  );
  process.exit(1);
}

// ── Initialize client and server ──

const client = new ObsidianClient(apiUrl, apiKey);

const server = new McpServer({
  name: "obsidian-rest-mcp",
  version: "1.0.0",
});

// ── Register all tools ──

registerVaultTools(server, client);
registerSearchTools(server, client);
registerTagsTools(server, client);
registerOpenTools(server, client);
registerCommandsTools(server, client);
registerPeriodicTools(server, client);
registerActiveFileTools(server, client);

// ── Start server ──

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Failed to start MCP server:", error);
  process.exit(1);
});
