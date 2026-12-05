/** Agent-facing endpoints shown on the dashboard (built by Lane A / Lane B). Change here if a path moves. */
export const AGENT_ENDPOINTS = {
  mcp: "/api/mcp",
  apiMe: "/api/v1/me",
  apiCreateRoom: "/api/v1/drafts",
  docs: "/docs/agents",
  brief: "/api/brief",
  upload: "/dashboard/upload",
} as const;
