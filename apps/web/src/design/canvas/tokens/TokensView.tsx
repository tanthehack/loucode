// The Tokens view (ADR 0037): takes the canvas area. Collections on the side, the theme's tokens
// as rows and its modes as columns, the theme files it reads, and what it keeps as written.
import type { DesignThemeSnapshot } from "@t3tools/contracts";
import type {
  DesignModeKey,
  DesignTokenEdit,
  DesignTokenUsage,
} from "@t3tools/contracts/designCanvas";
import { automaticCollectionFor, type TokenCollection } from "@t3tools/design-core/collections";
import type { DesignFile } from "@t3tools/design-core/designFile";
import type { FrameDoc } from "@t3tools/design-core/model";
import { themeTokenType, type Theme, type ThemeModeGroup } from "@t3tools/design-core/theme";
import { FileIcon, LockIcon, PlusIcon, SearchIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "../../../components/ui/alert";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Text } from "../../../components/ui/text";
import type { ThemeEditOutcome } from "./themeController";
import {
  confirmThemeFiles,
  createCollection,
  designFileOrEmpty,
  moveTokens,
  renameCollection,
} from "./themeData";
import {
  AddModeDialog,
  CollectionNameDialog,
  CreateTokenDialog,
  DeleteTokenDialog,
  RemoveModeDialog,
  RenameTokenDialog,
} from "./TokenDialogs";
import { aliasTargets, framesUsingMode, tokenColumns, tokenRows, tokensUsing } from "./tokenRows";
import { TokenTable, type ColumnAction, type TokenAction } from "./TokenTable";

export interface TokensViewProps {
  readonly theme: Theme | null;
  readonly snapshot: DesignThemeSnapshot | null;
  readonly collections: ReadonlyArray<TokenCollection>;
  readonly designFile: DesignFile | null;
  readonly designFileError: string | null;
  readonly status: "loading" | "ready" | "error";
  readonly error: string | null;
  /** The current page's frames, to say how many still use a mode being removed. */
  readonly frameDocs: ReadonlyArray<FrameDoc | null>;
  readonly onEdit: (
    edits: ReadonlyArray<DesignTokenEdit>,
    options?: { readonly groupId?: string | undefined },
  ) => Promise<ThemeEditOutcome>;
  readonly onWriteDesignFile: (file: DesignFile) => Promise<ThemeEditOutcome>;
  /** Opens a theme file (relative to the checkout) in Lou's editor. */
  readonly onOpenFile: (path: string) => void;
}

type Dialog =
  | { readonly kind: "create" }
  | { readonly kind: "rename"; readonly name: string }
  | {
      readonly kind: "delete";
      readonly name: string;
      readonly frameUsages: ReadonlyArray<DesignTokenUsage> | null;
    }
  | { readonly kind: "addMode"; readonly group: ThemeModeGroup | null }
  | { readonly kind: "removeMode"; readonly mode: DesignModeKey; readonly label: string }
  | { readonly kind: "newCollection"; readonly names: ReadonlyArray<string> }
  | { readonly kind: "renameCollection"; readonly collection: TokenCollection };

/** The side list's selection: a collection, every token, or the "Kept as written" list. */
type Section =
  | { readonly kind: "all" }
  | { readonly kind: "collection"; readonly id: string }
  | {
      readonly kind: "kept";
    };

const ORIGIN_LABEL = {
  project: "This project",
  "workspace-package": "Workspace package",
  package: "Installed package",
} as const;

export function TokensView(props: TokensViewProps) {
  const { theme, snapshot } = props;
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<Section>({ kind: "all" });
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [codeFiles, setCodeFiles] = useState<{
    readonly name: string;
    readonly files: ReadonlyArray<string>;
  } | null>(null);

  if (theme === null) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <Text variant="meta" tone={props.status === "error" ? "destructive" : "muted"}>
          {props.status === "error" ? (props.error ?? "The theme could not be read.") : null}
        </Text>
      </div>
    );
  }

  const designFile = designFileOrEmpty(props.designFile);
  const canWriteDesignFile = props.designFileError === null;
  const collectionId = section.kind === "collection" ? section.id : null;
  const selected = props.collections.find((collection) => collection.id === collectionId) ?? null;
  const columns = tokenColumns(theme);
  const rows = tokenRows(theme, props.collections, { query, collectionId });
  const workspacePackageFiles = new Set(
    (snapshot?.files ?? [])
      .filter((file) => file.origin === "workspace-package")
      .map((file) => file.path),
  );
  const automaticIdOf = (name: string) =>
    automaticCollectionFor(theme, name, themeTokenType(theme, name));

  const close = () => setDialog(null);
  /** Runs a dialog's write; the dialog closes when it lands. */
  const submit = async (run: () => Promise<ThemeEditOutcome>) => {
    setBusy(true);
    const outcome = await run();
    setBusy(false);
    if (outcome.ok) close();
    return outcome;
  };
  const edit = (edits: ReadonlyArray<DesignTokenEdit>, options?: { readonly groupId?: string }) =>
    void props.onEdit(edits, options);
  const writeDesignFile = (file: DesignFile) => props.onWriteDesignFile(file);

  const onTokenAction = (action: TokenAction) => {
    switch (action.kind) {
      case "rename":
        return setDialog({ kind: "rename", name: action.name });
      case "delete":
        return setDialog({ kind: "delete", name: action.name, frameUsages: null });
      case "newCollection":
        return setDialog({ kind: "newCollection", names: [action.name] });
      case "move":
        void writeDesignFile(
          moveTokens(
            designFile,
            props.collections,
            [action.name],
            automaticIdOf,
            action.collectionId,
          ),
        );
    }
  };
  const onColumnAction = (action: ColumnAction) => {
    if (action.kind === "addMode") {
      return setDialog({ kind: "addMode", group: action.column.group });
    }
    if (action.column.mode !== null) {
      setDialog({ kind: "removeMode", mode: action.column.mode, label: action.column.label });
    }
  };

  const issues = theme.issues;
  const filesNeedAttention =
    snapshot !== null &&
    (!snapshot.confirmed ||
      snapshot.files.some((file) => file.error !== undefined || file.text === null) ||
      props.designFileError !== null);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {filesNeedAttention && snapshot !== null ? (
        <div className="border-b border-border p-3">
          <Alert variant={snapshot.confirmed ? "warning" : "info"} controlAlignment="first-line">
            <FileIcon aria-hidden />
            <AlertTitle>{snapshot.confirmed ? "Theme files" : "Theme files found"}</AlertTitle>
            <AlertDescription>
              <span>
                Tokens are read from these files, in this order. A later file wins over an earlier
                one.
              </span>
              <ul className="flex flex-col gap-1">
                {snapshot.files.map((file) => (
                  <li key={file.path} className="flex min-w-0 flex-wrap items-center gap-2">
                    <Text variant="meta" tone="strong" mono truncate>
                      {file.path}
                    </Text>
                    <Badge size="sm" variant={file.origin === "package" ? "warning" : "secondary"}>
                      {file.origin === "package" ? <LockIcon aria-hidden /> : null}
                      {file.packageName
                        ? `${file.packageName}${file.packageVersion ? `@${file.packageVersion}` : ""}`
                        : ORIGIN_LABEL[file.origin]}
                    </Badge>
                    {file.error !== undefined || file.text === null ? (
                      <Text variant="meta" tone="destructive">
                        {file.error ?? "The file is missing."}
                      </Text>
                    ) : null}
                  </li>
                ))}
              </ul>
              {props.designFileError !== null ? (
                <Text variant="meta" tone="destructive">
                  {props.designFileError} Fix it before changing collections or theme files here.
                </Text>
              ) : null}
            </AlertDescription>
            {!snapshot.confirmed ? (
              <AlertAction>
                <Button
                  size="sm"
                  disabled={!canWriteDesignFile || snapshot.files.length === 0}
                  onClick={() =>
                    void writeDesignFile(
                      confirmThemeFiles(
                        designFile,
                        snapshot.files.map((file) => file.path),
                      ),
                    )
                  }
                >
                  Use these
                </Button>
              </AlertAction>
            ) : null}
          </Alert>
        </div>
      ) : null}
      {codeFiles !== null && codeFiles.files.length > 0 ? (
        <div className="border-b border-border p-3">
          <Alert variant="warning" controlAlignment="first-line">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>Code still uses {codeFiles.name}</AlertTitle>
            <AlertDescription>
              <span>The design files are updated. Ask an agent to rename it in these files:</span>
              <ul className="flex flex-col gap-0.5">
                {codeFiles.files.map((file) => (
                  <li key={file}>
                    <Text variant="meta" mono>
                      {file}
                    </Text>
                  </li>
                ))}
              </ul>
            </AlertDescription>
            <AlertAction>
              <Button
                variant="ghost-muted"
                size="icon-micro"
                aria-label="Dismiss"
                onClick={() => setCodeFiles(null)}
              >
                <XIcon aria-hidden />
              </Button>
            </AlertAction>
          </Alert>
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1">
        <nav
          aria-label="Collections"
          className="flex w-[220px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-2"
        >
          <SectionButton
            label="All tokens"
            count={theme.tokens.size}
            current={section.kind === "all"}
            onClick={() => setSection({ kind: "all" })}
          />
          <Text variant="caption" tone="dim" render={<h3 />}>
            <span className="block px-2 pt-2 pb-1">Collections</span>
          </Text>
          {props.collections.map((collection) => (
            <SectionButton
              key={collection.id}
              label={collection.name}
              count={collection.tokens.length}
              current={collection.id === collectionId}
              onClick={() => setSection({ kind: "collection", id: collection.id })}
            />
          ))}
          <Button
            variant="ghost-muted"
            size="sm"
            className="w-full justify-start"
            disabled={!canWriteDesignFile}
            onClick={() => setDialog({ kind: "newCollection", names: [] })}
          >
            <PlusIcon aria-hidden />
            New collection
          </Button>
          <span className="flex-1" />
          <SectionButton
            label="Kept as written"
            count={issues.length}
            current={section.kind === "kept"}
            onClick={() => setSection({ kind: "kept" })}
          />
        </nav>
        <section aria-label="Tokens" className="flex min-w-0 flex-1 flex-col">
          {section.kind === "kept" ? (
            <KeptAsWritten issues={issues} onOpenFile={props.onOpenFile} />
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <div className="flex w-64 min-w-0 items-center gap-1.5">
                  <SearchIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  <Input
                    size="compact"
                    aria-label="Search tokens"
                    placeholder="Search tokens"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                {selected !== null ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!canWriteDesignFile}
                    onClick={() => setDialog({ kind: "renameCollection", collection: selected })}
                  >
                    Rename collection
                  </Button>
                ) : null}
                <span className="flex-1" />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDialog({ kind: "addMode", group: null })}
                >
                  <PlusIcon aria-hidden />
                  Mode
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setDialog({ kind: "create" })}>
                  <PlusIcon aria-hidden />
                  Token
                </Button>
              </div>
              {rows.length === 0 ? (
                <div className="p-6">
                  <Text variant="meta" tone="muted">
                    {query.trim() === ""
                      ? "No tokens here yet."
                      : `No tokens match “${query.trim()}”.`}
                  </Text>
                </div>
              ) : (
                <TokenTable
                  theme={theme}
                  rows={rows}
                  columns={columns}
                  collections={props.collections}
                  workspacePackageFiles={workspacePackageFiles}
                  onEdit={edit}
                  onTokenAction={onTokenAction}
                  onColumnAction={onColumnAction}
                  onOpenFile={props.onOpenFile}
                />
              )}
            </>
          )}
        </section>
      </div>
      {dialog?.kind === "create" ? (
        <CreateTokenDialog
          theme={theme}
          collections={props.collections}
          busy={busy}
          onClose={close}
          onCreate={(token) =>
            void submit(async () => {
              const created = await props.onEdit([
                {
                  type: "createToken",
                  name: token.name,
                  value: token.value,
                  ...(token.collectionId === null ? {} : { collection: token.collectionId }),
                },
              ]);
              // The theme only places it; membership of a regrouped collection is design.json's.
              if (
                !created.ok ||
                token.collectionId === null ||
                token.collectionId === automaticCollectionFor(theme, token.name, token.type)
              ) {
                return created;
              }
              return writeDesignFile(
                moveTokens(
                  designFile,
                  props.collections,
                  [token.name],
                  () => automaticCollectionFor(theme, token.name, token.type),
                  token.collectionId,
                ),
              );
            })
          }
        />
      ) : null}
      {dialog?.kind === "rename" ? (
        <RenameTokenDialog
          theme={theme}
          name={dialog.name}
          busy={busy}
          onClose={close}
          onRename={(newName) =>
            void submit(async () => {
              const outcome = await props.onEdit([
                { type: "renameToken", name: dialog.name, newName },
              ]);
              if (outcome.ok && outcome.result) {
                setCodeFiles({ name: dialog.name, files: outcome.result.codeFiles });
              }
              return outcome;
            })
          }
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <DeleteTokenDialog
          key={dialog.frameUsages === null ? "local" : "server"}
          name={dialog.name}
          tokenUsers={tokensUsing(theme, dialog.name)}
          frameUsages={dialog.frameUsages}
          replacements={aliasTargets(theme, dialog.name)}
          busy={busy}
          onClose={close}
          onDelete={(replaceWith) =>
            void submit(async () => {
              const outcome = await props.onEdit([
                {
                  type: "deleteToken",
                  name: dialog.name,
                  ...(replaceWith === null ? {} : { replaceWith }),
                },
              ]);
              if (!outcome.ok && outcome.failure?.code === "token_in_use") {
                setDialog({ ...dialog, frameUsages: outcome.failure.usages });
              }
              return outcome;
            })
          }
        />
      ) : null}
      {dialog?.kind === "addMode" ? (
        <AddModeDialog
          theme={theme}
          group={dialog.group}
          busy={busy}
          onClose={close}
          onAdd={(mode) => void submit(() => props.onEdit([{ type: "addMode", mode }]))}
        />
      ) : null}
      {dialog?.kind === "removeMode" ? (
        <RemoveModeDialog
          label={dialog.label}
          framesUsing={framesUsingMode(props.frameDocs, theme, dialog.mode)}
          busy={busy}
          onClose={close}
          onRemove={() =>
            void submit(() => props.onEdit([{ type: "removeMode", mode: dialog.mode }]))
          }
        />
      ) : null}
      {dialog?.kind === "newCollection" ? (
        <CollectionNameDialog
          title="New collection"
          initial=""
          submitLabel="Create collection"
          busy={busy}
          onClose={close}
          onSave={(name) =>
            void submit(async () => {
              const created = createCollection(designFile, props.collections, name, dialog.names);
              const outcome = await writeDesignFile(created.file);
              if (outcome.ok) setSection({ kind: "collection", id: created.id });
              return outcome;
            })
          }
        />
      ) : null}
      {dialog?.kind === "renameCollection" ? (
        <CollectionNameDialog
          title={`Rename ${dialog.collection.name}`}
          initial={dialog.collection.name}
          submitLabel="Rename"
          busy={busy}
          onClose={close}
          onSave={(name) =>
            void submit(() =>
              writeDesignFile(renameCollection(designFile, dialog.collection.id, name)),
            )
          }
        />
      ) : null}
    </div>
  );
}

function SectionButton(props: {
  readonly label: string;
  readonly count: number;
  readonly current: boolean;
  readonly onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-pressed={props.current}
      className="w-full justify-start"
      onClick={props.onClick}
    >
      <span className="min-w-0 flex-1 truncate text-start">{props.label}</span>
      <Text variant="caption" tone="dim" numeric>
        {props.count}
      </Text>
    </Button>
  );
}

/** What the theme keeps that the canvas doesn't edit, with file and line (ADR 0035). */
function KeptAsWritten(props: {
  readonly issues: Theme["issues"];
  readonly onOpenFile: (path: string) => void;
}) {
  if (props.issues.length === 0) {
    return (
      <div className="p-6">
        <Text variant="meta" tone="muted">
          Everything in the theme files can be edited here.
        </Text>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <Text variant="meta" tone="muted" render={<p />}>
        The theme keeps these as written. The canvas doesn't change them; edit them in the file.
      </Text>
      <ul className="flex flex-col">
        {props.issues.map((issue) => (
          <li
            key={`${issue.path}:${issue.line}:${issue.code}:${issue.message}`}
            className="flex min-w-0 items-baseline gap-3 border-b border-border/40 py-2"
          >
            <Button
              variant="link"
              size="micro"
              className="shrink-0"
              onClick={() => props.onOpenFile(issue.path)}
            >
              <span className="font-mono">
                {issue.path}:{issue.line}
              </span>
            </Button>
            <Text variant="meta">{issue.message}</Text>
          </li>
        ))}
      </ul>
    </div>
  );
}
