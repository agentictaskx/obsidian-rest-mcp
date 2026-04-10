import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ObsidianClient } from "../client.js";
import {
  ReadFileSchema,
  WriteFileSchema,
  AppendToFileSchema,
  PatchFileSchema,
  DeleteFileSchema,
  ListDirectorySchema,
  checkIdempotency,
} from "../types.js";
import type { NoteJson } from "../types.js";

export function registerVaultTools(server: McpServer, client: ObsidianClient): void {
  // ── read_file ──
  server.tool(
    "read_file",
    "Read a file from the Obsidian vault. Supports targeting specific headings, blocks, or frontmatter.",
    ReadFileSchema.shape,
    async (params) => {
      try {
        const headers: Record<string, string> = {};

        if (params.format === "json") {
          headers["Accept"] = "application/vnd.olrapi.note+json";
        } else {
          headers["Accept"] = "text/markdown";
        }

        if (params.target_type) {
          headers["Target-Type"] = params.target_type;
        }
        if (params.target) {
          headers["Target"] = params.target;
        }

        const response = await client.get(params.path, headers);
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

  // ── write_file ──
  server.tool(
    "write_file",
    "Create or overwrite a file in the Obsidian vault. Supports optimistic concurrency via expected_mtime.",
    WriteFileSchema.shape,
    async (params) => {
      try {
        // Optimistic concurrency check
        if (params.expected_mtime !== undefined) {
          const checkHeaders: Record<string, string> = {
            Accept: "application/vnd.olrapi.note+json",
          };
          const checkResponse = await client.get(params.path, checkHeaders);

          if (checkResponse.ok) {
            const json = (await checkResponse.json()) as NoteJson;
            const actualMtime = json.stat?.mtime;
            if (actualMtime !== undefined && actualMtime !== params.expected_mtime) {
              return {
                isError: true,
                content: [
                  {
                    type: "text",
                    text:
                      `File was modified since last read. ` +
                      `Expected mtime: ${params.expected_mtime}, actual: ${actualMtime}. ` +
                      `Re-read the file before writing.`,
                  },
                ],
              };
            }
          }
          // If file doesn't exist (404), proceed with write (it's a create)
        }

        const headers: Record<string, string> = {};
        if (params.target_type) headers["Target-Type"] = params.target_type;
        if (params.target) headers["Target"] = params.target;

        const response = await client.put(params.path, params.content, headers);
        await client.handleResponse(response);
        return {
          content: [{ type: "text", text: `Successfully wrote to ${params.path}` }],
        };
      } catch (error: unknown) {
        return {
          isError: true,
          content: [{ type: "text", text: (error as Error).message }],
        };
      }
    }
  );

  // ── append_to_file ──
  server.tool(
    "append_to_file",
    "Append content to an existing file in the Obsidian vault. Supports idempotency keys to prevent duplicate appends.",
    AppendToFileSchema.shape,
    async (params) => {
      try {
        if (checkIdempotency(params.idempotency_key)) {
          return {
            content: [
              {
                type: "text",
                text: `Operation already applied (idempotency key: ${params.idempotency_key})`,
              },
            ],
          };
        }

        const headers: Record<string, string> = {};
        if (params.target_type) headers["Target-Type"] = params.target_type;
        if (params.target) headers["Target"] = params.target;
        if (params.create_target_if_missing) {
          headers["Create-Target-If-Missing"] = "true";
        }

        const response = await client.post(params.path, params.content, headers);
        await client.handleResponse(response);
        return {
          content: [{ type: "text", text: `Successfully appended to ${params.path}` }],
        };
      } catch (error: unknown) {
        return {
          isError: true,
          content: [{ type: "text", text: (error as Error).message }],
        };
      }
    }
  );

  // ── patch_file ──
  server.tool(
    "patch_file",
    "Partially update a file in the Obsidian vault by targeting a specific heading, block, or frontmatter key.",
    PatchFileSchema.shape,
    async (params) => {
      try {
        if (checkIdempotency(params.idempotency_key)) {
          return {
            content: [
              {
                type: "text",
                text: `Operation already applied (idempotency key: ${params.idempotency_key})`,
              },
            ],
          };
        }

        const headers: Record<string, string> = {
          Operation: params.operation,
          "Target-Type": params.target_type,
          Target: params.target,
        };
        if (params.create_target_if_missing) {
          headers["Create-Target-If-Missing"] = "true";
        }

        const response = await client.patch(params.path, params.content, headers);
        const text = await client.handleResponse(response);
        return {
          content: [
            {
              type: "text",
              text: text || `Successfully patched ${params.path} (${params.operation} on ${params.target_type}:${params.target})`,
            },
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

  // ── delete_file ──
  server.tool(
    "delete_file",
    "Delete a file from the Obsidian vault. Requires explicit confirmation (confirm: true).",
    DeleteFileSchema.shape,
    async (params) => {
      try {
        if (!params.confirm) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: `Delete requires explicit confirmation. Set confirm: true to delete ${params.path}.`,
              },
            ],
          };
        }

        const response = await client.del(params.path);
        await client.handleResponse(response);
        return {
          content: [{ type: "text", text: `Successfully deleted ${params.path}` }],
        };
      } catch (error: unknown) {
        return {
          isError: true,
          content: [{ type: "text", text: (error as Error).message }],
        };
      }
    }
  );

  // ── list_directory ──
  server.tool(
    "list_directory",
    "List files and folders in an Obsidian vault directory.",
    ListDirectorySchema.shape,
    async (params) => {
      try {
        const response = await client.listDirectory(params.path);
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
