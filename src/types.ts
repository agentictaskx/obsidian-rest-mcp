import { z } from "zod";

// ── Vault Tools ──

export const ReadFileSchema = z.object({
  path: z.string().describe("Path to the file in the vault (e.g. 'folder/note.md')"),
  format: z
    .enum(["markdown", "json"])
    .optional()
    .default("markdown")
    .describe("Response format: 'markdown' for raw content, 'json' for content + frontmatter + tags + stat"),
  target_type: z
    .enum(["heading", "block", "frontmatter"])
    .optional()
    .describe("Target a specific section: heading, block reference, or frontmatter"),
  target: z
    .string()
    .optional()
    .describe("Section identifier (e.g. heading name, block ID, or frontmatter key)"),
});

export const WriteFileSchema = z.object({
  path: z.string().describe("Path to the file in the vault"),
  content: z.string().describe("Full file content to write (overwrites existing)"),
  target_type: z
    .enum(["heading", "block", "frontmatter"])
    .optional()
    .describe("Target a specific section to overwrite"),
  target: z.string().optional().describe("Section identifier"),
  expected_mtime: z
    .number()
    .optional()
    .describe(
      "Expected modification time (Unix ms) for optimistic concurrency. " +
        "If provided, the write is rejected when the file has been modified since this timestamp."
    ),
});

export const AppendToFileSchema = z.object({
  path: z.string().describe("Path to the file in the vault"),
  content: z.string().describe("Content to append"),
  target_type: z
    .enum(["heading", "block", "frontmatter"])
    .optional()
    .describe("Target section to append into"),
  target: z.string().optional().describe("Section identifier"),
  create_target_if_missing: z
    .boolean()
    .optional()
    .default(false)
    .describe("Create the target heading/block if it does not exist"),
  idempotency_key: z
    .string()
    .optional()
    .describe(
      "Arbitrary string to prevent duplicate appends on retry. " +
        "If the same key is seen within 5 minutes, the operation is skipped."
    ),
});

export const PatchFileSchema = z.object({
  path: z.string().describe("Path to the file in the vault"),
  content: z.string().describe("Content for the patch operation"),
  operation: z
    .enum(["append", "prepend", "replace"])
    .describe("How to apply the content to the target section"),
  target_type: z
    .enum(["heading", "block", "frontmatter"])
    .describe("Type of target section"),
  target: z.string().describe("Section identifier"),
  create_target_if_missing: z
    .boolean()
    .optional()
    .default(false)
    .describe("Create the target heading/block if it does not exist"),
  idempotency_key: z
    .string()
    .optional()
    .describe("Prevents duplicate patches on retry (5-minute TTL)"),
});

export const DeleteFileSchema = z.object({
  path: z.string().describe("Path to the file to delete"),
  confirm: z
    .boolean()
    .describe("Must be true to confirm deletion. Rejected if false or missing."),
});

export const ListDirectorySchema = z.object({
  path: z
    .string()
    .optional()
    .default("")
    .describe("Directory path in the vault (empty string for vault root)"),
});

// ── Search Tools ──

export const SearchSimpleSchema = z.object({
  query: z.string().describe("Text search query"),
  context_length: z
    .number()
    .optional()
    .default(100)
    .describe("Number of characters of context around each match"),
});

export const SearchAdvancedSchema = z.object({
  query: z.string().describe("Search query (Dataview DQL or JsonLogic JSON)"),
  type: z
    .enum(["dataview", "jsonlogic"])
    .describe("Query language: 'dataview' for DQL, 'jsonlogic' for JsonLogic"),
});

// ── Tags ──

export const GetTagsSchema = z.object({});

// ── Open ──

export const OpenFileSchema = z.object({
  path: z.string().describe("Path to the file to open in Obsidian"),
  new_leaf: z
    .boolean()
    .optional()
    .default(false)
    .describe("Open in a new pane/tab"),
});

// ── Commands ──

export const CommandsSchema = z.object({
  action: z
    .enum(["list", "execute"])
    .describe("'list' to get all commands, 'execute' to run a specific command"),
  command_id: z
    .string()
    .optional()
    .describe("Command ID to execute (required when action is 'execute')"),
});

// ── Periodic Notes ──

export const PeriodicNotesSchema = z.object({
  period: z
    .enum(["daily", "weekly", "monthly", "quarterly", "yearly"])
    .describe("Periodic note period"),
  action: z
    .enum(["read", "write", "append", "patch", "delete"])
    .describe("Operation to perform on the periodic note"),
  content: z
    .string()
    .optional()
    .describe("Content for write/append/patch actions"),
  operation: z
    .enum(["append", "prepend", "replace"])
    .optional()
    .describe("Patch operation type (required for action: 'patch')"),
  target_type: z
    .enum(["heading", "block", "frontmatter"])
    .optional()
    .describe("Target section type"),
  target: z.string().optional().describe("Section identifier"),
  create_target_if_missing: z
    .boolean()
    .optional()
    .default(false)
    .describe("Create target if missing (for append/patch)"),
  year: z.number().optional().describe("Year for specific date"),
  month: z.number().optional().describe("Month for specific date (1-12)"),
  day: z.number().optional().describe("Day for specific date (1-31)"),
  format: z
    .enum(["markdown", "json"])
    .optional()
    .default("markdown")
    .describe("Response format for read action"),
  expected_mtime: z
    .number()
    .optional()
    .describe("Optimistic concurrency guard for write action"),
  idempotency_key: z
    .string()
    .optional()
    .describe("Prevents duplicate operations for append/patch (5-minute TTL)"),
  confirm: z
    .boolean()
    .optional()
    .describe("Must be true to confirm delete action"),
});

// ── Active File ──

export const ActiveFileSchema = z.object({
  action: z
    .enum(["read", "write", "append", "patch", "delete"])
    .describe("Operation to perform on the currently active file in Obsidian"),
  content: z
    .string()
    .optional()
    .describe("Content for write/append/patch actions"),
  operation: z
    .enum(["append", "prepend", "replace"])
    .optional()
    .describe("Patch operation type (required for action: 'patch')"),
  target_type: z
    .enum(["heading", "block", "frontmatter"])
    .optional()
    .describe("Target section type"),
  target: z.string().optional().describe("Section identifier"),
  create_target_if_missing: z
    .boolean()
    .optional()
    .default(false)
    .describe("Create target if missing (for append/patch)"),
  format: z
    .enum(["markdown", "json"])
    .optional()
    .default("markdown")
    .describe("Response format for read action"),
  expected_mtime: z
    .number()
    .optional()
    .describe("Optimistic concurrency guard for write action"),
  idempotency_key: z
    .string()
    .optional()
    .describe("Prevents duplicate operations for append/patch (5-minute TTL)"),
  confirm: z
    .boolean()
    .optional()
    .describe("Must be true to confirm delete action"),
});

// ── Response Types ──

export interface NoteJson {
  content: string;
  frontmatter?: Record<string, unknown>;
  tags?: string[];
  stat?: {
    ctime: number;
    mtime: number;
    size: number;
  };
  path?: string;
}

export interface SearchMatch {
  match: { start: number; end: number };
  context: string;
}

export interface SearchResult {
  filename: string;
  score?: number;
  matches?: SearchMatch[];
  result?: unknown;
}

export interface Tag {
  tag: string;
  count: number;
}

export interface Command {
  id: string;
  name: string;
}

export interface DirectoryListing {
  files: string[];
}

// ── Idempotency Store ──

const idempotencyStore = new Map<string, number>();

const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function checkIdempotency(key: string | undefined): boolean {
  if (!key) return false;
  const existing = idempotencyStore.get(key);
  if (existing !== undefined) return true;
  idempotencyStore.set(key, Date.now());
  setTimeout(() => {
    idempotencyStore.delete(key);
  }, IDEMPOTENCY_TTL_MS);
  return false;
}
