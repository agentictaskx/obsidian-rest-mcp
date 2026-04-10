import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ObsidianClient } from "../client.js";
import { CommandsSchema } from "../types.js";

export function registerCommandsTools(server: McpServer, client: ObsidianClient): void {
  server.tool(
    "commands",
    "List available Obsidian commands or execute a specific command. " +
      "Command execution is gated by the OBSIDIAN_ALLOWED_COMMANDS environment variable (comma-separated command IDs). " +
      "If not set, only listing is available.",
    CommandsSchema.shape,
    async (params) => {
      try {
        if (params.action === "list") {
          const response = await client.listCommands();
          const text = await client.handleResponse(response);
          return { content: [{ type: "text", text }] };
        }

        // action === "execute"
        if (!params.command_id) {
          return {
            isError: true,
            content: [
              { type: "text", text: "command_id is required when action is 'execute'" },
            ],
          };
        }

        // Allowlist check
        const allowedEnv = process.env.OBSIDIAN_ALLOWED_COMMANDS;
        if (!allowedEnv) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text:
                  "Command execution is disabled. Set OBSIDIAN_ALLOWED_COMMANDS environment variable " +
                  "with a comma-separated list of allowed command IDs to enable execution.",
              },
            ],
          };
        }

        const allowedCommands = allowedEnv
          .split(",")
          .map((id) => id.trim())
          .filter((id) => id.length > 0);

        if (!allowedCommands.includes(params.command_id)) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text:
                  `Command '${params.command_id}' is not in the allowed list. ` +
                  `Allowed commands: ${allowedCommands.join(", ")}`,
              },
            ],
          };
        }

        const response = await client.executeCommand(params.command_id);
        await client.handleResponse(response);
        return {
          content: [
            { type: "text", text: `Successfully executed command: ${params.command_id}` },
          ],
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
