import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ObsidianClient } from "../client.js";
import { PeriodicNotesSchema, checkIdempotency } from "../types.js";
import type { NoteJson } from "../types.js";

export function registerPeriodicTools(server: McpServer, client: ObsidianClient): void {
  server.tool(
    "periodic_notes",
    "Read, write, append, patch, or delete periodic notes (daily, weekly, monthly, quarterly, yearly). " +
      "Optionally specify a date with year/month/day parameters.",
    PeriodicNotesSchema.shape,
    async (params) => {
      try {
        const { period, action, year, month, day } = params;
        const dateOpts = { year, month, day };

        // ── Read ──
        if (action === "read") {
          const headers: Record<string, string> = {};
          if (params.format === "json") {
            headers["Accept"] = "application/vnd.olrapi.note+json";
          } else {
            headers["Accept"] = "text/markdown";
          }
          if (params.target_type) headers["Target-Type"] = params.target_type;
          if (params.target) headers["Target"] = params.target;

          const response = await client.periodicRequest("GET", period, {
            ...dateOpts,
            headers,
          });
          const text = await client.handleResponse(response);
          return { content: [{ type: "text", text }] };
        }

        // ── Write ──
        if (action === "write") {
          if (params.content === undefined) {
            return {
              isError: true,
              content: [{ type: "text", text: "content is required for write action" }],
            };
          }

          // Optimistic concurrency check
          if (params.expected_mtime !== undefined) {
            const checkHeaders: Record<string, string> = {
              Accept: "application/vnd.olrapi.note+json",
            };
            const checkResponse = await client.periodicRequest("GET", period, {
              ...dateOpts,
              headers: checkHeaders,
            });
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
          }

          const headers: Record<string, string> = { "Content-Type": "text/markdown" };
          if (params.target_type) headers["Target-Type"] = params.target_type;
          if (params.target) headers["Target"] = params.target;

          const response = await client.periodicRequest("PUT", period, {
            ...dateOpts,
            headers,
            body: params.content,
          });
          await client.handleResponse(response);
          return {
            content: [
              { type: "text", text: `Successfully wrote ${period} periodic note` },
            ],
          };
        }

        // ── Append ──
        if (action === "append") {
          if (params.content === undefined) {
            return {
              isError: true,
              content: [{ type: "text", text: "content is required for append action" }],
            };
          }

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

          const headers: Record<string, string> = { "Content-Type": "text/markdown" };
          if (params.target_type) headers["Target-Type"] = params.target_type;
          if (params.target) headers["Target"] = params.target;
          if (params.create_target_if_missing) {
            headers["Create-Target-If-Missing"] = "true";
          }

          const response = await client.periodicRequest("POST", period, {
            ...dateOpts,
            headers,
            body: params.content,
          });
          await client.handleResponse(response);
          return {
            content: [
              { type: "text", text: `Successfully appended to ${period} periodic note` },
            ],
          };
        }

        // ── Patch ──
        if (action === "patch") {
          if (params.content === undefined || !params.operation || !params.target_type || !params.target) {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: "content, operation, target_type, and target are required for patch action",
                },
              ],
            };
          }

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
            "Content-Type": "text/markdown",
            Operation: params.operation,
            "Target-Type": params.target_type,
            Target: params.target,
          };
          if (params.create_target_if_missing) {
            headers["Create-Target-If-Missing"] = "true";
          }

          const response = await client.periodicRequest("PATCH", period, {
            ...dateOpts,
            headers,
            body: params.content,
          });
          const text = await client.handleResponse(response);
          return {
            content: [
              {
                type: "text",
                text: text || `Successfully patched ${period} periodic note`,
              },
            ],
          };
        }

        // ── Delete ──
        if (action === "delete") {
          if (!params.confirm) {
            return {
              isError: true,
              content: [
                {
                  type: "text",
                  text: `Delete requires explicit confirmation. Set confirm: true to delete the ${period} periodic note.`,
                },
              ],
            };
          }

          const response = await client.periodicRequest("DELETE", period, dateOpts);
          await client.handleResponse(response);
          return {
            content: [
              { type: "text", text: `Successfully deleted ${period} periodic note` },
            ],
          };
        }

        return {
          isError: true,
          content: [{ type: "text", text: `Unknown action: ${action}` }],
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
