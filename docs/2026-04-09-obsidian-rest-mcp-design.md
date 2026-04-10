# Obsidian REST MCP — Design Spec

**Status:** Draft
**Date:** 2026-04-09
**Author:** Neal Zhang

## Objective

Build a full-featured MCP server that exposes the Obsidian Local REST API (v3.6.1) as Claude Code tools, replacing the broken `obsidian-local-rest-api-mcp` npm package.

## Context

The existing `obsidian-local-rest-api-mcp` npm package returns 404 errors on all tool calls despite the REST API itself being healthy and authenticated. Rather than debugging a third-party package, we build a purpose-built MCP server that maps directly to the documented OpenAPI spec.

## Constraints

- Must work with Obsidian Local REST API v3.6.1+
- No external HTTP libraries — native `fetch` only
- Environment variable configuration only (no config files)
- Self-signed TLS certificate support required (per-connection, NOT process-wide)
- stdio transport (standard MCP pattern)
- Command execution gated by allowlist (env var opt-in)
- All mutations must be safe under retries and concurrent edits

## Architecture

### Project Location

```
~/.claude/mcp-servers/obsidian-rest-mcp/
```

### Project Structure

```
obsidian-rest-mcp/
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts              # Entry point, MCP server setup, tool registration
│   ├── client.ts             # HTTP client wrapper for REST API
│   ├── tools/
│   │   ├── vault.ts          # read_file, write_file, append_to_file, patch_file, delete_file, list_directory
│   │   ├── search.ts         # search_simple, search_advanced
│   │   ├── periodic.ts       # periodic_notes (grouped)
│   │   ├── commands.ts       # commands (grouped)
│   │   ├── active-file.ts    # active_file (grouped)
│   │   ├── tags.ts           # get_tags
│   │   └── open.ts           # open_file
│   └── types.ts              # Shared types and Zod schemas
└── dist/                     # Compiled output
```

### Runtime

- **Language:** TypeScript
- **Target:** ES2022, Node 18+
- **Dependencies:** `@modelcontextprotocol/sdk`, `zod` (for schema validation)
- **Build:** `tsc` compiles to `dist/`
- **Execution:** `node dist/index.js` via MCP config

### MCP Configuration (settings.json)

```json
{
  "mcpServers": {
    "obsidian": {
      "command": "node",
      "args": ["C:/Users/nealzhang/.claude/mcp-servers/obsidian-rest-mcp/dist/index.js"],
      "env": {
        "OBSIDIAN_API_KEY": "<key>",
        "OBSIDIAN_API_URL": "https://localhost:27124"
      }
    }
  }
}
```

**Note:** No `NODE_TLS_REJECT_UNAUTHORIZED=0` — TLS bypass is handled per-connection in the HTTP client (see below).

## HTTP Client (`client.ts`)

A thin wrapper around native `fetch` with **per-connection TLS handling**:

- Reads `OBSIDIAN_API_URL` and `OBSIDIAN_API_KEY` from `process.env`
- Sets `Authorization: Bearer <key>` on all requests
- **Per-connection TLS bypass:** Creates a custom `https.Agent` with `rejectUnauthorized: false` scoped to the Obsidian base URL only. Uses Node's `undici` dispatcher or the `agent` option on `fetch` to restrict the TLS exception to localhost Obsidian requests. No process-wide `NODE_TLS_REJECT_UNAUTHORIZED` modification.
- Properly URL-encodes vault paths (spaces, special chars)
- Normalizes path separators to forward slashes
- Passes custom headers for sub-document targeting
- Maps HTTP errors to structured error messages

```typescript
import { Agent } from 'node:https';

// TLS bypass scoped to Obsidian's self-signed cert only
const tlsAgent = new Agent({ rejectUnauthorized: false });

class ObsidianClient {
  constructor(baseUrl: string, apiKey: string)
  get(path: string, headers?: Record<string, string>): Promise<Response>
  put(path: string, body: string, headers?: Record<string, string>): Promise<Response>
  post(path: string, body: string, headers?: Record<string, string>): Promise<Response>
  patch(path: string, body: string, headers?: Record<string, string>): Promise<Response>
  delete(path: string): Promise<Response>
}
```

### TLS Security Design

The Obsidian Local REST API uses a self-signed certificate. Instead of the dangerous `NODE_TLS_REJECT_UNAUTHORIZED=0` (which disables TLS verification process-wide for ALL outbound HTTPS), we use a scoped approach:

- Create a Node.js `https.Agent` with `rejectUnauthorized: false`
- Pass this agent only to `fetch` calls targeting the Obsidian base URL
- Any other outbound HTTPS request (if added in the future) retains full TLS verification
- The agent is constructed once at client initialization, not per-request

## Tool Inventory

### Individual Tools (9 — high frequency)

#### `read_file`
- **Endpoint:** `GET /vault/{path}`
- **Params:** `path` (required), `format` (optional: `"markdown"` | `"json"`, default `"markdown"`), `target_type` (optional), `target` (optional)
- **Returns:** File content as markdown string, or JSON with content + frontmatter + tags + stat

#### `write_file`
- **Endpoint:** `PUT /vault/{path}`
- **Params:** `path` (required), `content` (required), `target_type` (optional), `target` (optional), `expected_mtime` (optional — optimistic concurrency guard, see Mutation Safety)
- **Returns:** Confirmation message, or updated content if targeted

#### `append_to_file`
- **Endpoint:** `POST /vault/{path}`
- **Params:** `path` (required), `content` (required), `target_type` (optional), `target` (optional), `create_target_if_missing` (optional, default false), `idempotency_key` (optional — prevents duplicate appends on retry, see Mutation Safety)
- **Returns:** Confirmation message, or updated content if targeted

#### `patch_file`
- **Endpoint:** `PATCH /vault/{path}`
- **Params:** `path` (required), `content` (required), `operation` (required: `"append"` | `"prepend"` | `"replace"`), `target_type` (required), `target` (required), `create_target_if_missing` (optional), `idempotency_key` (optional)
- **Returns:** Updated file content

#### `delete_file`
- **Endpoint:** `DELETE /vault/{path}`
- **Params:** `path` (required), `confirm` (required, must be `true` — explicit confirmation gate to prevent accidental deletions)
- **Returns:** Confirmation message including the deleted path

#### `list_directory`
- **Endpoint:** `GET /vault/` or `GET /vault/{path}/`
- **Params:** `path` (optional, defaults to vault root)
- **Returns:** Array of filenames and folder names

#### `search_simple`
- **Endpoint:** `POST /search/simple/`
- **Params:** `query` (required), `context_length` (optional, default 100)
- **Returns:** Array of `{filename, score, matches}`

#### `get_tags`
- **Endpoint:** `GET /tags/`
- **Params:** None
- **Returns:** Array of `{name, count}`

#### `open_file`
- **Endpoint:** `POST /open/{path}`
- **Params:** `path` (required), `new_leaf` (optional, default false)
- **Returns:** Confirmation

### Grouped Tools (3 — lower frequency)

#### `search_advanced`
- **Endpoint:** `POST /search/`
- **Params:** `query` (required), `type` (required: `"dataview"` | `"jsonlogic"`)
- **Returns:** Array of `{filename, result}`

#### `commands`
- **Endpoint:** `GET /commands/` or `POST /commands/{commandId}/`
- **Params:** `action` (required: `"list"` | `"execute"`), `command_id` (required for execute)
- **Returns:** Command list or execution confirmation
- **Security:** Command execution is gated by an allowlist. Only commands whose IDs are in `OBSIDIAN_ALLOWED_COMMANDS` env var (comma-separated) can be executed. `list` always returns the full command list for discoverability, but `execute` rejects any command not on the allowlist. If `OBSIDIAN_ALLOWED_COMMANDS` is not set, `execute` is disabled entirely (list-only mode).

#### `periodic_notes`
- **Endpoints:** `GET|PUT|POST|PATCH|DELETE /periodic/{period}/` or `/periodic/{period}/{year}/{month}/{day}/`
- **Params:** `period` (required), `action` (required: `"read"` | `"write"` | `"append"` | `"patch"` | `"delete"`), `content` (for write/append/patch), `operation` (for patch), `target_type`, `target`, `year`, `month`, `day`, `format`
- **Returns:** Note content or confirmation

#### `active_file`
- **Endpoints:** `GET|PUT|POST|PATCH|DELETE /active/`
- **Params:** `action` (required: `"read"` | `"write"` | `"append"` | `"patch"` | `"delete"`), `content` (for write/append/patch), `operation` (for patch), `target_type`, `target`, `format`
- **Returns:** File content or confirmation

## Error Handling

| HTTP Status | MCP Error Message |
|-------------|-------------------|
| 200/204 | Success — return content or confirmation |
| 400 | API error message (bad request / invalid query) |
| 404 | File, command, or target not found |
| 405 | Operation not allowed on this target type |
| Connection refused | "Obsidian is not running or REST API plugin is not enabled" |
| 401/403 | "Invalid API key — check OBSIDIAN_API_KEY environment variable" |

## Mutation Safety

All mutating tools (write, append, patch, delete) include safeguards against common failure modes in MCP tool execution where retries, timeouts, and concurrent edits are normal.

### Optimistic Concurrency (`write_file`)

`write_file` accepts an optional `expected_mtime` parameter (Unix timestamp in milliseconds). When provided, the tool:

1. Reads the file's current `stat.mtime` via `GET /vault/{path}` (JSON format)
2. Compares against `expected_mtime`
3. If mismatch: returns an error with both timestamps — "File was modified since last read (expected mtime: X, actual: Y). Re-read the file before writing."
4. If match or `expected_mtime` not provided: proceeds with the write

This prevents silent overwrites of content modified by the user or another process between read and write.

### Idempotency (`append_to_file`, `patch_file`)

These tools accept an optional `idempotency_key` parameter (arbitrary string). When provided:

1. The MCP server maintains an in-memory set of recently seen keys (TTL: 5 minutes)
2. If the key was already seen, the tool returns success without re-executing — "Operation already applied (idempotency key: X)"
3. If new, the operation executes and the key is recorded

This prevents duplicate appends when MCP retries a tool call after a timeout. The in-memory store is acceptable since the MCP server process lifetime matches the Claude Code session.

### Delete Confirmation (`delete_file`)

`delete_file` requires an explicit `confirm: true` parameter. If `confirm` is missing or `false`, the tool returns an error: "Delete requires explicit confirmation. Set confirm: true to delete {path}."

This adds a mandatory acknowledgment step — the LLM must explicitly pass the confirmation flag, preventing accidental deletion from parameter-filling errors.

### Periodic Notes & Active File Mutations

The grouped `periodic_notes` and `active_file` tools inherit the same safety mechanisms for their write/append/patch/delete actions:
- `expected_mtime` for write actions
- `idempotency_key` for append/patch actions
- `confirm: true` required for delete actions

### Edge Cases

- **Binary files:** `read_file` on images/PDFs returns metadata-only message, no binary streaming
- **Empty vault paths:** `list_directory` with no path defaults to vault root
- **Missing env vars:** Server fails fast at startup with clear error message
- **Large files:** No truncation — full content passed through
- **Path separators:** Both `/` and `\` accepted, normalized to `/` before API call
- **URL encoding:** Spaces and special characters encoded automatically

## Success Criteria

1. All 12 tools register and appear in Claude Code tool list
2. `read_file` / `write_file` / `list_directory` work against the live vault
3. `search_simple` returns results matching vault content
4. `periodic_notes` can read/write daily notes
5. Errors from Obsidian (404, 400) surface as clear MCP error messages
6. Server starts cleanly and fails fast with helpful message if Obsidian is not running
7. TLS bypass is scoped to Obsidian localhost only — no process-wide `NODE_TLS_REJECT_UNAUTHORIZED`
8. `write_file` with stale `expected_mtime` returns a concurrency error, not a silent overwrite
9. `append_to_file` with duplicate `idempotency_key` returns success without re-executing
10. `delete_file` without `confirm: true` is rejected
11. `commands` execute action is rejected when command ID is not in `OBSIDIAN_ALLOWED_COMMANDS`
