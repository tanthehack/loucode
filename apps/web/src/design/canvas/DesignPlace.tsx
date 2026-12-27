import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { ThreadId, type DesignClientRequest, type DesignClientResponse } from "@t3tools/contracts";
import type { DesignModeKey, DesignPageId } from "@t3tools/contracts/designCanvas";
import type { Theme } from "@t3tools/design-core/theme";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, ChevronDownIcon, GitBranchIcon, MoonIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useStore } from "zustand";

import { Button } from "../../components/ui/button";
import {
  Menu,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "../../components/ui/menu";
import { SidebarInset, useSidebar } from "../../components/ui/sidebar";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../../components/ui/tabs";
import { Toggle } from "../../components/ui/toggle";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../components/ui/tooltip";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../../components/WorkspaceBreadcrumb";
import { WorkspacePageHeader } from "../../components/WorkspacePageHeader";
import { isElectron } from "../../env";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useProject } from "../../state/entities";
import { useEnvironment } from "../../state/environments";
import {
  answerDesignClientRequests,
  createDesignCanvasSource,
  createDesignEditClient,
  type DesignCanvasSource,
  type DesignCanvasTarget,
} from "./canvasSource";
import {
  canvasDisplayStatus,
  createDesignCanvasController,
  displayedFrame,
  displayedPage,
  frameKey,
  type DesignCanvasState,
  type LoadedFrame,
} from "./canvasStore";
import { CanvasSlot, measureCanvasNode } from "./CanvasSlot";
import {
  checkoutFromRoute,
  designCheckoutKey,
  type DesignCheckout,
  type DesignPlaceSearch,
} from "./checkout";
import { designPlaceExitHref } from "./designPlaceNavigation";
import { createDesignEditing } from "./editing/designEditing";
import { systemDarkMode } from "./inspector/modeRows";
import { InspectorPanel } from "./InspectorPanel";
import { LayersPanel } from "./LayersPanel";
import { captureDesignScreenshot } from "./screenshot/captureForCheckout";
import { readDesktopDesignCapture } from "./screenshot/screenshotBridge";
import { selectionForAgent, useDesignSelectionStore } from "./selectionStore";
import { ThreadPanel } from "./ThreadPanel";
import { TokensPanel } from "./tokens/TokensPanel";
import { useDesignTheme } from "./tokens/useDesignTheme";

type DockTab = "layers" | "thread";

/** The Design place (ADRs 0030, 0031, 0034). One checkout per mount: switching checkout remounts. */
export default function DesignPlace(props: {
  readonly params: { readonly environmentId: string; readonly projectId: string };
  readonly search: DesignPlaceSearch;
}) {
  const checkout = checkoutFromRoute(props.params, props.search);
  const project = useProject(scopeProjectRef(checkout.environmentId, checkout.projectId));
  // The canvas RPCs name the checkout by its root directory (ADR 0034).
  const cwd = checkout.worktreePath ?? project?.workspaceRoot ?? null;
  if (cwd === null) return <SidebarInset className="h-dvh" />;
  return (
    <DesignPlaceForCheckout
      key={`${designCheckoutKey(checkout)}\u0000${cwd}`}
      checkout={checkout}
      target={{ environmentId: checkout.environmentId, cwd }}
      search={props.search}
    />
  );
}

/** Step 0 has no project tokens yet (no server source for them), so frames draw without values. */
const DESIGN_TOKENS: { readonly [name: string]: string } = {};

const NO_PREVIEW: ReadonlyArray<DesignModeKey> = [];

/** Answers what an agent asks the open canvas for, on behalf of its design tools. */
async function answerAgent(
  request: DesignClientRequest,
  canvas: DesignCanvasState,
  source: DesignCanvasSource,
  theme: Theme | null,
): Promise<DesignClientResponse["result"]> {
  if (request.kind === "selection") {
    const selection = useDesignSelectionStore.getState();
    const docForFrame = (frameId: string) =>
      selection.pageId === null
        ? null
        : (canvas.frames[frameKey(selection.pageId, frameId)]?.doc ?? null);
    return { kind: "selection", selection: selectionForAgent(selection, docForFrame) };
  }
  const outcome = await captureDesignScreenshot(source, request.input, DESIGN_TOKENS, theme);
  if (!outcome.ok) return { kind: "error", message: outcome.error.message.slice(0, 500) };
  const { mimeType, width, height, data } = outcome.result;
  return { kind: "screenshot", capture: { mimeType, width, height, data } };
}

function DesignPlaceForCheckout(props: {
  readonly checkout: DesignCheckout;
  readonly target: DesignCanvasTarget;
  readonly search: DesignPlaceSearch;
}) {
  const { checkout, search } = props;
  const [target] = useState(props.target);
  const navigate = useNavigate();
  const project = useProject(scopeProjectRef(checkout.environmentId, checkout.projectId));
  const [source] = useState(() => createDesignCanvasSource(target));
  const [controller] = useState(() => createDesignCanvasController(source, search.page ?? null));
  const [editing] = useState(() =>
    createDesignEditing(controller, createDesignEditClient(target), DESIGN_TOKENS),
  );
  const canvas = useStore(controller.store);
  const connection = useEnvironment(checkout.environmentId)?.connection ?? null;
  const status = canvasDisplayStatus(canvas.status, connection);
  const [dockTab, setDockTab] = useState<DockTab>(search.thread ? "thread" : "layers");
  const checkoutKey = designCheckoutKey(checkout);
  const designTheme = useDesignTheme(target);
  const [tokensOpen, setTokensOpen] = useState(false);
  const { theme, applyThemeEdits, collections } = designTheme;
  const currentTheme = useStableCallback(() => theme);
  // "Preview as dark" for themes whose dark follows the system only; app state, never saved.
  const [previewDark, setPreviewDark] = useState(false);
  const systemDark = theme ? systemDarkMode(theme) : null;
  const previewModes = previewDark && systemDark ? [systemDark] : NO_PREVIEW;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the checkout's design/ folder through the canvas source while the place is open
  useEffect(() => {
    useDesignSelectionStore.getState().enter(checkoutKey, null);
    const stopCanvas = controller.start();
    const stopEditing = editing.start(() => document.querySelector("[data-design-place]"));
    return () => {
      stopEditing();
      stopCanvas();
    };
  }, [controller, editing, checkoutKey]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- answers agents' selection and screenshot requests over the server's client bridge while the place is open
  useEffect(
    () =>
      answerDesignClientRequests(target, readDesktopDesignCapture() !== null, (request) =>
        answerAgent(request, controller.store.getState(), source, currentTheme()),
      ),
    [target, controller, source, currentTheme],
  );

  useCollapseThreadSidebarWhileOpen();

  const setSearch = (next: Partial<DesignPlaceSearch>) =>
    void navigate({
      to: "/design/$environmentId/$projectId",
      params: { environmentId: checkout.environmentId, projectId: checkout.projectId },
      search: (previous: DesignPlaceSearch) => ({ ...previous, ...next }),
      replace: true,
    });
  const selectPage = (pageId: DesignPageId) => {
    setTokensOpen(false);
    controller.setCurrentPage(pageId);
    useDesignSelectionStore.getState().enter(checkoutKey, pageId);
    setSearch({ page: pageId });
  };
  const selectThread = (threadId: ThreadId) => setSearch({ thread: threadId });
  const leave = () =>
    void navigate({
      href: designPlaceExitHref({
        pathname: `/design/${checkout.environmentId}/${checkout.projectId}`,
        search: { ...search },
      }),
    });

  const setViewWidth = (width: number) => useDesignSelectionStore.getState().setViewWidth(width);
  const listedPage = canvas.pages.find((page) => page.pageId === canvas.currentPageId);
  // With Lou's pending edits and in-gesture previews (editing/editPipeline.ts).
  const currentPage = listedPage ? displayedPage(canvas, listedPage) : null;
  const loaded: Record<string, LoadedFrame> = {};
  for (const frame of currentPage?.frames ?? []) {
    const entry = displayedFrame(canvas, frameKey(currentPage!.pageId, frame.frameId));
    if (entry) loaded[frame.frameId] = entry;
  }
  const checkoutLabel = checkout.worktreePath?.split(/[\\/]/).at(-1) ?? "Main checkout";

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none isolate">
      <div
        data-design-place=""
        className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground"
      >
        <WorkspacePageHeader electron={isElectron}>
          <WorkspaceBreadcrumb ariaLabel="Design canvas" className="min-w-0 flex-1">
            <WorkspaceBreadcrumbItem className="truncate text-muted-foreground">
              {project?.title ?? "Project"}
            </WorkspaceBreadcrumbItem>
            <WorkspaceBreadcrumbSeparator />
            <WorkspaceBreadcrumbItem current>
              {canvas.pages.length > 1 ? (
                <Menu>
                  <MenuTrigger
                    render={<Button variant="ghost" size="sm" />}
                    aria-label="Switch page"
                  >
                    {currentPage?.name ?? "Design"}
                    <ChevronDownIcon aria-hidden />
                  </MenuTrigger>
                  <MenuPopup align="start">
                    <MenuRadioGroup
                      value={canvas.currentPageId}
                      onValueChange={(value) => selectPage(String(value))}
                    >
                      {canvas.pages.map((page) => (
                        <MenuRadioItem key={page.pageId} value={page.pageId}>
                          {page.name}
                        </MenuRadioItem>
                      ))}
                    </MenuRadioGroup>
                  </MenuPopup>
                </Menu>
              ) : (
                <span className="truncate">{currentPage?.name ?? "Design"}</span>
              )}
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
          <Tooltip>
            <TooltipTrigger
              render={<span />}
              className="flex min-w-0 items-center gap-1.5 text-meta text-muted-foreground"
            >
              <GitBranchIcon aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{checkoutLabel}</span>
            </TooltipTrigger>
            <TooltipPopup side="bottom">
              {checkout.worktreePath ?? project?.workspaceRoot ?? checkoutLabel}
            </TooltipPopup>
          </Tooltip>
          {systemDark ? (
            <Toggle
              size="sm"
              pressed={previewDark}
              onPressedChange={setPreviewDark}
              className="[-webkit-app-region:no-drag]"
            >
              <MoonIcon aria-hidden />
              Preview as dark
            </Toggle>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="[-webkit-app-region:no-drag]"
            onClick={leave}
          >
            <ArrowLeftIcon aria-hidden />
            {search.thread ? "Back to thread" : "Back"}
          </Button>
        </WorkspacePageHeader>
        <div className="flex min-h-0 flex-1">
          <aside
            aria-label="Layers and thread"
            className="flex w-[300px] shrink-0 flex-col border-r border-border"
          >
            <Tabs
              value={dockTab}
              onValueChange={(value) => setDockTab(value as DockTab)}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="px-2 pt-2 pb-1">
                <TabsList className="w-full">
                  <TabsTab value="layers">Layers</TabsTab>
                  <TabsTab value="thread">Thread</TabsTab>
                </TabsList>
              </div>
              <TabsPanel value="layers" className="flex min-h-0 flex-1 flex-col">
                {status === "error" ? (
                  <p className="p-3 text-meta text-danger">{canvas.error}</p>
                ) : (
                  <LayersPanel
                    pages={canvas.pages}
                    currentPageId={canvas.currentPageId}
                    frames={(currentPage?.frames ?? []).map((frame) => ({
                      frameId: frame.frameId,
                      name: frame.name,
                      doc: loaded[frame.frameId]?.doc ?? null,
                    }))}
                    onSelectPage={selectPage}
                    tokensOpen={tokensOpen}
                    onOpenTokens={() => setTokensOpen(true)}
                  />
                )}
              </TabsPanel>
              <TabsPanel value="thread" className="flex min-h-0 flex-1 flex-col">
                <ThreadPanel
                  checkout={checkout}
                  workspaceRoot={project?.workspaceRoot ?? null}
                  requestedThreadId={search.thread ? ThreadId.make(search.thread) : null}
                  onSelectThread={selectThread}
                />
              </TabsPanel>
            </Tabs>
          </aside>
          <main aria-label="Canvas" className="flex min-h-0 min-w-0 flex-1 flex-col">
            {tokensOpen ? (
              <TokensPanel
                target={target}
                designTheme={designTheme}
                frameDocs={Object.values(loaded).map((frame) => frame.doc)}
              />
            ) : status === "loading" ? null : status === "error" ? (
              <p className="p-6 text-meta text-danger">{canvas.error}</p>
            ) : currentPage === null ? (
              <CanvasSlot page={null} />
            ) : (
              <CanvasSlot
                page={currentPage}
                loaded={loaded}
                tokens={DESIGN_TOKENS}
                theme={theme}
                previewModes={previewModes}
                {...editing.callbacks}
                onTargetWidthChange={setViewWidth}
              />
            )}
          </main>
          {tokensOpen ? null : (
            <aside
              aria-label="Inspector"
              className="flex w-[270px] shrink-0 flex-col border-l border-border"
            >
              <InspectorPanel
                controller={controller}
                editor={editing.editor}
                measureNode={measureCanvasNode}
                theme={theme}
                previewModes={previewModes}
                collections={collections}
                onThemeEdit={applyThemeEdits}
              />
            </aside>
          )}
        </div>
      </div>
    </SidebarInset>
  );
}

/**
 * ADR 0030 shrinks the thread sidebar while the canvas is open. The app has no icon rail yet, so
 * it collapses, and comes back as it was when the place closes.
 */
function useCollapseThreadSidebarWhileOpen() {
  const { open, setOpen, isMobile } = useSidebar();
  const [wasOpen] = useState(open);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the sidebar's open state lives in its own store; the place borrows it while mounted
  useEffect(() => {
    if (isMobile) return;
    setOpen(false);
    return () => {
      if (wasOpen) setOpen(true);
    };
  }, [isMobile, setOpen, wasOpen]);
}
