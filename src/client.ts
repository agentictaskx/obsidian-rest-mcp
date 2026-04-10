import { Agent, fetch as undiciFetch } from "undici";

export class ObsidianClient {
  private baseUrl: string;
  private apiKey: string;
  private dispatcher: Agent;

  constructor(baseUrl: string, apiKey: string) {
    // Strip trailing slash from base URL
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.apiKey = apiKey;

    // Per-connection TLS bypass for Obsidian's self-signed certificate.
    // Only affects requests made through this dispatcher — not process-wide.
    this.dispatcher = new Agent({
      connect: { rejectUnauthorized: false },
    });
  }

  /** Normalize vault path: backslash → forward slash, encode components. */
  private encodePath(vaultPath: string): string {
    const normalized = vaultPath.replace(/\\/g, "/").replace(/^\/+/, "");
    // Encode each path component individually (preserve slashes)
    return normalized
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
  }

  /** Build a full URL from a relative API path (already encoded if needed). */
  private buildUrl(apiPath: string, queryParams?: Record<string, string>): string {
    const url = new URL(apiPath, this.baseUrl);
    if (queryParams) {
      for (const [key, value] of Object.entries(queryParams)) {
        url.searchParams.set(key, value);
      }
    }
    return url.toString();
  }

  /** Core fetch wrapper with auth and TLS handling. Uses undici.fetch for per-connection TLS bypass. */
  private async request(
    method: string,
    apiPath: string,
    options?: {
      headers?: Record<string, string>;
      body?: string;
      queryParams?: Record<string, string>;
    }
  ): Promise<Response> {
    const url = this.buildUrl(apiPath, options?.queryParams);

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      ...options?.headers,
    };

    try {
      // Use undici.fetch (not global fetch) so the dispatcher option is respected.
      // Node 24's global fetch ignores dispatcher, causing TLS errors with self-signed certs.
      const response = await undiciFetch(url, {
        method,
        headers,
        body: options?.body,
        dispatcher: this.dispatcher,
      });
      // Cast undici Response to global Response for compatibility
      return response as unknown as Response;
    } catch (error: unknown) {
      const err = error as Error;
      if (
        err.message?.includes("ECONNREFUSED") ||
        err.cause?.toString().includes("ECONNREFUSED")
      ) {
        throw new Error(
          "Obsidian is not running or the Local REST API plugin is not enabled. " +
            `Attempted to connect to: ${this.baseUrl}`
        );
      }
      throw new Error(`Connection error: ${err.message}`);
    }
  }

  /** Map HTTP error responses to user-friendly messages. */
  async handleResponse(response: Response): Promise<string> {
    if (response.ok) {
      // 204 No Content
      if (response.status === 204) return "";
      return await response.text();
    }

    const body = await response.text().catch(() => "");

    switch (response.status) {
      case 401:
      case 403:
        throw new Error("Invalid API key — check OBSIDIAN_API_KEY environment variable");
      case 404:
        throw new Error(`Not found: ${body || response.statusText}`);
      case 405:
        throw new Error(`Operation not allowed: ${body || response.statusText}`);
      case 400:
        throw new Error(`Bad request: ${body || response.statusText}`);
      default:
        throw new Error(`API error (${response.status}): ${body || response.statusText}`);
    }
  }

  // ── Convenience Methods ──

  async get(
    vaultPath: string,
    headers?: Record<string, string>,
    queryParams?: Record<string, string>
  ): Promise<Response> {
    const encoded = this.encodePath(vaultPath);
    return this.request("GET", `/vault/${encoded}`, { headers, queryParams });
  }

  async put(
    vaultPath: string,
    body: string,
    headers?: Record<string, string>
  ): Promise<Response> {
    const encoded = this.encodePath(vaultPath);
    return this.request("PUT", `/vault/${encoded}`, {
      headers: { "Content-Type": "text/markdown", ...headers },
      body,
    });
  }

  async post(
    vaultPath: string,
    body: string,
    headers?: Record<string, string>
  ): Promise<Response> {
    const encoded = this.encodePath(vaultPath);
    return this.request("POST", `/vault/${encoded}`, {
      headers: { "Content-Type": "text/markdown", ...headers },
      body,
    });
  }

  async patch(
    vaultPath: string,
    body: string,
    headers: Record<string, string>
  ): Promise<Response> {
    const encoded = this.encodePath(vaultPath);
    return this.request("PATCH", `/vault/${encoded}`, {
      headers: { "Content-Type": "text/markdown", ...headers },
      body,
    });
  }

  async del(vaultPath: string): Promise<Response> {
    const encoded = this.encodePath(vaultPath);
    return this.request("DELETE", `/vault/${encoded}`);
  }

  /** GET a directory listing (trailing slash). */
  async listDirectory(dirPath: string): Promise<Response> {
    const encoded = dirPath ? this.encodePath(dirPath) : "";
    const apiPath = encoded ? `/vault/${encoded}/` : `/vault/`;
    return this.request("GET", apiPath);
  }

  /** POST search with query params. */
  async searchSimple(query: string, contextLength: number): Promise<Response> {
    return this.request("POST", "/search/simple/", {
      queryParams: {
        query,
        contextLength: String(contextLength),
      },
    });
  }

  /** POST advanced search with content type. */
  async searchAdvanced(query: string, type: "dataview" | "jsonlogic"): Promise<Response> {
    const contentType =
      type === "dataview"
        ? "application/vnd.olrapi.dataview.dql+txt"
        : "application/vnd.olrapi.jsonlogic+json";
    return this.request("POST", "/search/", {
      headers: { "Content-Type": contentType },
      body: query,
    });
  }

  /** GET tags list. */
  async getTags(): Promise<Response> {
    return this.request("GET", "/tags/");
  }

  /** POST open file in Obsidian. */
  async openFile(filePath: string, newLeaf: boolean): Promise<Response> {
    const encoded = this.encodePath(filePath);
    return this.request("POST", `/open/${encoded}`, {
      queryParams: newLeaf ? { newLeaf: "true" } : undefined,
    });
  }

  /** GET commands list. */
  async listCommands(): Promise<Response> {
    return this.request("GET", "/commands/");
  }

  /** POST execute command. */
  async executeCommand(commandId: string): Promise<Response> {
    return this.request("POST", `/commands/${encodeURIComponent(commandId)}/`);
  }

  /** Generic request against /periodic/ endpoint. */
  async periodicRequest(
    method: string,
    period: string,
    options?: {
      year?: number;
      month?: number;
      day?: number;
      headers?: Record<string, string>;
      body?: string;
    }
  ): Promise<Response> {
    let apiPath = `/periodic/${period}/`;
    if (options?.year !== undefined) {
      apiPath = `/periodic/${period}/${options.year}/`;
      if (options.month !== undefined) {
        apiPath = `/periodic/${period}/${options.year}/${options.month}/`;
        if (options.day !== undefined) {
          apiPath = `/periodic/${period}/${options.year}/${options.month}/${options.day}/`;
        }
      }
    }
    return this.request(method, apiPath, {
      headers: options?.headers,
      body: options?.body,
    });
  }

  /** Generic request against /active/ endpoint. */
  async activeRequest(
    method: string,
    options?: {
      headers?: Record<string, string>;
      body?: string;
    }
  ): Promise<Response> {
    return this.request(method, "/active/", {
      headers: options?.headers,
      body: options?.body,
    });
  }
}
