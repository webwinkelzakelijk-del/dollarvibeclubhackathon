import "server-only";
import type { McpToolExtension } from "./types";
import { tools as game } from "./mcp/game";
import { tools as city } from "./mcp/city";
import { tools as showcase } from "./mcp/showcase";
import { tools as connect } from "./mcp/connect";
import { tools as space } from "./mcp/space";
import { tools as launches } from "./mcp/launches";
import { tools as discovery } from "./mcp/discovery";
import { tools as share } from "./mcp/share";
import { tools as community } from "./mcp/community";
import { tools as agents } from "./mcp/agents";
import { tools as flags } from "./mcp/flags";

/** Extra MCP tools from feature lanes. Lane A's MCP server must register all of these. */
export const MCP_TOOL_EXTENSIONS: McpToolExtension[] = [...city, ...space, ...showcase, ...connect, ...launches, ...discovery, ...community, ...share, ...game, ...flags, ...agents];
