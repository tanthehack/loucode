# Fork seams

Places where loucode edits upstream T3 Code files (ADR 0021). Fork code lives in its own folders; these are the small hooks into existing files. One line each: file, why.

## Design canvas server

- `apps/server/package.json`: depends on `@t3tools/design-core`.
- `apps/server/vite.config.ts`: copies `src/design/designGuide.md` beside the bundle.
- `apps/server/src/server.ts`: provides the DesignCanvas and DesignClientBridge layers.
- `apps/server/src/ws.ts`: adds the `design.*` RPC handlers.
- `apps/server/src/ws.test.ts`: mocks the design services the handlers need.
- `apps/server/src/auth/RpcAuthorization.ts`: read scope for the design reads and subscriptions.
- `apps/server/src/observability/RpcInstrumentation.ts`: the "design" aggregate for the design RPCs.
- `apps/server/src/mcp/McpHttpServer.ts`: registers the design MCP toolkit and its screenshot tool.
- `apps/server/src/provider/AgentContextBudget.test.ts`: mocks the design services.
- `apps/server/src/provider/agentContextBudget.json`: tool list budget includes the design tools.
- `packages/contracts/src/rpc.ts`: adds the design methods to `WS_METHODS` and `WsRpcGroup`.
- `packages/contracts/src/index.ts`: exports `designCanvasRpc.ts`.
- `packages/contracts/src/clientRpcPermissions.ts`: design edits need filesystem write.

## Design canvas renderer

- `apps/web/package.json`: depends on `@t3tools/design-core` for the canvas renderer.
- `apps/web/src/components/design-system/DesignSystemPage.tsx`: renders the dev-only design canvas showcase section.
- `apps/web/src/components/design-system/DesignSystemSidebarNav.tsx`: links the showcase section.
