import "server-only";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { isLoggable, recordStep, versionIdFromText } from "./steps";

/**
 * F-4: wrap McpServer.registerTool so every write tool (core + feature lanes) is written to the owner's
 * live build log after it runs. Read-only tools are skipped. Logging never changes the tool's result.
 */
export function withBuildLog(server: McpServer, ownerId: string): void {
  const orig = server.registerTool.bind(server) as unknown as (name: string, config: unknown, cb: (...a: unknown[]) => unknown) => unknown;
  (server as unknown as { registerTool: unknown }).registerTool = (name: string, config: { inputSchema?: unknown }, cb: (...a: unknown[]) => Promise<CallToolResult>) =>
    orig(name, config, async (...a: unknown[]) => {
      const r = await cb(...a);
      if (isLoggable(name) && config?.inputSchema) {
        const text = (r?.content ?? []).map((c) => (c.type === "text" ? c.text : "")).join("\n");
        await recordStep(ownerId, "mcp", name, (a[0] ?? {}) as Record<string, unknown>, { versionId: versionIdFromText(text) }, !r?.isError);
      }
      return r;
    });
}
