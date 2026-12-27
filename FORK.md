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

## Design place (step 0)

- `apps/web/package.json`, `pnpm-lock.yaml`: depend on `@t3tools/design-core`.
- `packages/design-core/package.json`: export `./css` so the inspector can print a node's rule.
- `apps/web/src/routes/design.$environmentId.$projectId.tsx` (new route) and `apps/web/src/routeTree.gen.ts` (regenerated): the Design place URL.
- `apps/web/src/components/sidebar/mainAppLocation.ts`: the place is a utility page, so "Back" never returns to it.
- `apps/web/src/components/sidebar/SidebarProjectFolderHeader.tsx`: "Design canvas" hover action on a project folder.
- `apps/web/src/components/Sidebar.tsx`: wires that action, and adds "Open design canvas" to a thread's context menu (its worktree's canvas).
- `apps/web/src/components/CommandPalette.tsx`: "Open design canvas" / "Back to thread" action.
- `apps/web/src/components/AppSidebarLayout.tsx`: registers the `design.toggle` shortcut with the app shell's commands.
- `packages/contracts/src/keybindings.ts`, `packages/shared/src/keybindings.ts`, `apps/web/src/components/settings/KeybindingsSettings.logic.ts`: the `design.toggle` command, default `mod+alt+d`, and its label.
- `packages/contracts/src/ipc.ts`: `DesktopDesignCapture*` schemas and the optional `captureDesignHtml` bridge method.
- `apps/desktop/src/preload.ts`, `apps/desktop/src/ipc/channels.ts`, `apps/desktop/src/ipc/DesktopIpcHandlers.ts`: expose and install the offscreen frame capture.

## Design canvas integration (step 0)

- `packages/client-runtime/src/rpc/client.ts`: lists `subscribeDesignCanvas` and `subscribeDesignClientRequests` as subscriptions, so the place follows them with the shared `subscribe` (resubscribes across reconnects).

## Design canvas step 0 loose ends

- `apps/web/src/components/sidebar/SidebarChrome.tsx`: the footer row renders the "Design canvas" entry (`design/canvas/SidebarDesignEntry.tsx`).
- `apps/server/src/htmlRender/headlessChrome.ts`: `captureDesignPage` (and viewport height, scale and transparent options on `openPage`), so `design_screenshot` renders on the server when no desktop canvas can.
- `apps/server/src/mcp/McpHttpServer.ts`: provides the design frame renderer to the screenshot tool.

## Design canvas step 1: edit pipeline and inspector

- `packages/contracts/src/designCanvasRpc.ts`: optional `change` (who changed a frame, and whether it was an undo) on frame events, for the agent-edited dot.
- `apps/server/src/design/DesignCanvas.ts`: fills that `change` in when it publishes frame events.
- `apps/web/src/components/CommandPalette.tsx`: "Undo design edit" / "Redo design edit" while the Design place is open.

## Design canvas step 1: text editing

- `apps/web/src/design/canvas/CanvasController.ts`: `setTextInput` / `refreshOutlines`, and canvas input skips the element being edited as text.
- `apps/web/src/design/canvas/DesignCanvas.tsx`: `onEdit` prop, `useTextEditing`, and the text editing notice.
- `apps/server/src/preview/PreviewBrowser.ts`: the headless browser download resumes across restarts and fails only on a stall; `executableNoWait` answers with progress at once.
- `apps/server/src/preview/ServerBrowser.test.ts`, `apps/server/src/htmlRender/HtmlRender.test.ts`: their PreviewBrowser fakes add `executableNoWait`.

## Design canvas step 2: token contracts

- `packages/contracts/src/designCanvasRpc.ts`, `packages/contracts/src/clientRpcPermissions.ts`: `design.readTheme`, `design.applyThemeEdit`, `design.updateDesignFile` and the `theme` canvas event; the two writes need filesystem write.
- `apps/server/src/auth/RpcAuthorization.ts`: read scope for `design.readTheme`.
- `apps/server/src/observability/RpcInstrumentation.ts`: the "design" aggregate for the theme RPCs.
- `packages/design-core/src/css.ts`: parsed items carry source offsets, so theme edits splice only value text.
- `packages/design-core/src/history.ts`: a `theme` undo entry for theme file splices.
- `apps/server/src/provider/agentContextBudget.json`: the MCP tool list grows by `design_list_tokens`, `design_edit_tokens` and `design_set_modes` (63,431 bytes; a PR needs the agent-context-increase label).
- `evals/mcp-tool-use/cases/design-canvas.ndjson`: a guard case for `design_set_modes` (dark mode on a frame is the theme's mode, not hand-written colours).

## Design canvas step 2: tokens view

- `apps/web/src/design/canvas/canvasSource.ts`: the `theme` stream event, and one shared `subscribeDesignCanvas` stream per checkout for the canvas and the theme (`requestIn` exported for `design.readTheme`).
- `apps/web/src/design/canvas/DesignPlace.tsx`: `useDesignTheme(target)`, and the Tokens view replaces the canvas and inspector while open.
- `apps/web/src/design/canvas/LayersPanel.tsx`: the "Tokens" entry above Pages.
- `packages/design-core/package.json`: exports `./fixtures/themes` for the web tests.
- `packages/design-core/src/theme.ts`: groups declarations without `Map.groupBy`, which the web app's TypeScript lib lacks.

## Design canvas step 2: canvas and inspector

- `packages/design-core/src/themeCss.ts`: `emitThemeCss` takes an optional `media` list that pins `prefers-color-scheme`-only modes on or off, for the canvas's "Preview as dark".
- `apps/web/src/design/canvas/DesignPlace.tsx`: the "Preview as dark" header toggle, and the theme passed to the canvas, inspector and agent screenshots.

## Design canvas step 2: library flow contracts

- `packages/contracts/src/designCanvasRpc.ts`, `packages/contracts/src/clientRpcPermissions.ts`: `design.readLibrary`, `design.previewLibraryUpdate`, `design.acceptLibraryUpdate`, `design.prepareLibraryRelease`; accepting needs orchestration operate (it runs the package manager or hands off to an agent), a release needs source-control write.
- `apps/server/src/auth/RpcAuthorization.ts`: read scope for `design.readLibrary` and `design.previewLibraryUpdate`.
- `apps/server/src/observability/RpcInstrumentation.ts`: the "design" aggregate for the library RPCs.
- `packages/design-core/src/history.ts`: a `packageFiles` undo entry that restores `package.json` and the lockfile, then reinstalls.
