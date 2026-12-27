// The Tokens table (ADR 0037): tokens as rows, the base and each mode as columns. Only the rows in
// view are drawn, and a cell becomes an editor only while it's active, so 556 tokens across
// many modes scroll without work per row.
import type {
  DesignModeKey,
  DesignTokenEdit,
  DesignTokenType,
} from "@t3tools/contracts/designCanvas";
import type { TokenCollection } from "@t3tools/design-core/collections";
import type { Theme } from "@t3tools/design-core/theme";
import {
  EllipsisIcon,
  ExternalLinkIcon,
  LinkIcon,
  LockIcon,
  PlusIcon,
  RotateCcwIcon,
  UnlinkIcon,
} from "lucide-react";
import { useEffect, useState, type FocusEvent, type UIEvent } from "react";

import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../../../components/ui/menu";
import { Text } from "../../../components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../../components/ui/tooltip";
import { observeResize } from "../../../lib/observeResize";
import { randomUUID } from "../../../lib/utils";
import { CssColorField, CssNumberField, CssTextField } from "../inspector/fields";
import { hexColor } from "../inspector/fieldValues";
import { TokenPicker } from "./TokenPicker";
import {
  aliasTargets,
  tokenCell,
  type TokenCell,
  type TokenColumn,
  type TokenRow,
} from "./tokenRows";

const ROW_HEIGHT = 36;
const HEADER_HEIGHT = 40;
const NAME_WIDTH = 264;
const COLUMN_WIDTH = 216;
/** Rows drawn above and below the viewport, so a quick scroll doesn't show blanks. */
const OVERSCAN = 10;

export type TokenAction =
  | { readonly kind: "rename" | "delete"; readonly name: string }
  | { readonly kind: "move"; readonly name: string; readonly collectionId: string }
  | { readonly kind: "newCollection"; readonly name: string };

export type ColumnAction =
  | { readonly kind: "removeMode"; readonly column: TokenColumn }
  | { readonly kind: "addMode"; readonly column: TokenColumn };

export interface TokenTableProps {
  readonly theme: Theme;
  readonly rows: ReadonlyArray<TokenRow>;
  readonly columns: ReadonlyArray<TokenColumn>;
  readonly collections: ReadonlyArray<TokenCollection>;
  /** For "Edit in design system": the theme file's origin by path. */
  readonly workspacePackageFiles: ReadonlySet<string>;
  readonly onEdit: (
    edits: ReadonlyArray<DesignTokenEdit>,
    options?: { readonly groupId?: string },
  ) => void;
  readonly onTokenAction: (action: TokenAction) => void;
  readonly onColumnAction: (action: ColumnAction) => void;
  readonly onOpenFile: (path: string) => void;
}

/** Which rows are in view, updated only when a row crosses the edge. */
function useVisibleRows(count: number) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState({ first: 0, height: 900 });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the scroller's height comes from layout, which only a resize observer reports
  useEffect(() => {
    if (element === null) return;
    return observeResize(element, () => {
      const height = element.clientHeight;
      setView((current) => (current.height === height ? current : { ...current, height }));
    });
  }, [element]);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const first = Math.floor(event.currentTarget.scrollTop / ROW_HEIGHT);
    setView((current) => (current.first === first ? current : { ...current, first }));
  };
  const start = Math.max(0, view.first - OVERSCAN);
  const end = Math.min(count, view.first + Math.ceil(view.height / ROW_HEIGHT) + OVERSCAN);
  return { setScroller: setElement, onScroll, start, end };
}

export function TokenTable(props: TokenTableProps) {
  const { theme, rows, columns } = props;
  const [active, setActive] = useState<string | null>(null);
  const { setScroller, onScroll, start, end } = useVisibleRows(rows.length);
  const template = `${NAME_WIDTH}px repeat(${columns.length}, ${COLUMN_WIDTH}px)`;
  const width = NAME_WIDTH + columns.length * COLUMN_WIDTH;

  return (
    <div
      ref={setScroller}
      role="grid"
      aria-label="Tokens"
      aria-rowcount={rows.length + 1}
      className="min-h-0 flex-1 overflow-auto overscroll-contain"
      onScroll={onScroll}
    >
      <div
        role="row"
        className="sticky top-0 z-20 grid border-b border-border bg-background"
        style={{ gridTemplateColumns: template, width, height: HEADER_HEIGHT }}
      >
        <div
          role="columnheader"
          className="sticky left-0 z-10 flex items-center bg-background px-3"
        >
          <Text variant="caption" tone="dim">
            Token
          </Text>
        </div>
        {columns.map((column) => (
          <ColumnHeader key={column.key} column={column} onAction={props.onColumnAction} />
        ))}
      </div>
      <div style={{ height: start * ROW_HEIGHT, width }} />
      {rows.slice(start, end).map((row, offset) =>
        row.kind === "collection" ? (
          <div
            key={row.key}
            role="row"
            aria-rowindex={start + offset + 2}
            className="flex items-end border-b border-border/60 px-3 pb-1.5"
            style={{ height: ROW_HEIGHT, width }}
          >
            <span className="sticky left-3 flex items-baseline gap-2">
              <Text variant="meta" tone="strong">
                {row.collection.name}
              </Text>
              <Text variant="caption" tone="dim" numeric>
                {row.count}
              </Text>
            </span>
          </div>
        ) : (
          <div
            key={row.key}
            role="row"
            aria-rowindex={start + offset + 2}
            className="group/token grid border-b border-border/40 hover:bg-hover"
            style={{ gridTemplateColumns: template, width, height: ROW_HEIGHT }}
          >
            <NameCell
              theme={theme}
              name={row.name}
              collectionId={row.collectionId}
              collections={props.collections}
              onAction={props.onTokenAction}
            />
            {columns.map((column) => {
              const key = `${row.name}\u0000${column.key}`;
              return (
                <ValueCell
                  key={column.key}
                  theme={theme}
                  name={row.name}
                  type={row.type}
                  column={column}
                  active={active === key}
                  workspacePackageFiles={props.workspacePackageFiles}
                  onActivate={() => setActive(key)}
                  onDone={() => setActive((current) => (current === key ? null : current))}
                  onEdit={props.onEdit}
                  onOpenFile={props.onOpenFile}
                />
              );
            })}
          </div>
        ),
      )}
      <div style={{ height: (rows.length - end) * ROW_HEIGHT, width }} />
    </div>
  );
}

function ColumnHeader(props: {
  readonly column: TokenColumn;
  readonly onAction: (action: ColumnAction) => void;
}) {
  const { column } = props;
  const group = column.group;
  const editable = group !== null && group.kind !== "media";
  return (
    <div
      role="columnheader"
      className="group/column flex min-w-0 items-center gap-1 border-l border-border/40 px-3"
    >
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        {column.groupLabel !== null ? (
          <Text variant="micro" tone="dim" truncate>
            {column.groupLabel}
          </Text>
        ) : null}
        <Text variant="meta" tone={column.mode === null ? "strong" : "default"} truncate>
          {column.label}
        </Text>
      </div>
      {editable ? (
        <Menu>
          <MenuTrigger
            render={<Button variant="ghost-muted" size="icon-micro" />}
            aria-label={`${column.label} mode actions`}
          >
            <EllipsisIcon aria-hidden />
          </MenuTrigger>
          <MenuPopup align="end">
            {group.kind === "attribute" ? (
              <MenuItem onClick={() => props.onAction({ kind: "addMode", column })}>
                <PlusIcon aria-hidden />
                Add a mode to {group.label}
              </MenuItem>
            ) : null}
            <MenuItem
              variant="destructive"
              onClick={() => props.onAction({ kind: "removeMode", column })}
            >
              Remove {column.label}
            </MenuItem>
          </MenuPopup>
        </Menu>
      ) : null}
    </div>
  );
}

function NameCell(props: {
  readonly theme: Theme;
  readonly name: string;
  readonly collectionId: string;
  readonly collections: ReadonlyArray<TokenCollection>;
  readonly onAction: (action: TokenAction) => void;
}) {
  const { name } = props;
  const base = tokenCell(props.theme, name, null);
  return (
    <div role="rowheader" className="sticky left-0 z-10 flex min-w-0 bg-background">
      <div className="flex min-w-0 flex-1 items-center gap-1.5 px-3 group-hover/token:bg-hover">
        <Text variant="meta" mono truncate>
          {name}
        </Text>
        {base.readOnly ? (
          <LockIcon aria-label="From an installed design system" className="size-3 shrink-0" />
        ) : null}
        <span className="flex-1" />
        <Menu>
          <MenuTrigger
            render={<Button variant="ghost-muted" size="icon-micro" />}
            aria-label={`${name} actions`}
          >
            <EllipsisIcon aria-hidden />
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuItem
              disabled={base.readOnly}
              onClick={() => props.onAction({ kind: "rename", name })}
            >
              Rename…
            </MenuItem>
            <MenuSub>
              <MenuSubTrigger>Move to collection</MenuSubTrigger>
              <MenuSubPopup>
                {props.collections.map((collection) => (
                  <MenuItem
                    key={collection.id}
                    disabled={collection.id === props.collectionId}
                    onClick={() =>
                      props.onAction({ kind: "move", name, collectionId: collection.id })
                    }
                  >
                    {collection.name}
                  </MenuItem>
                ))}
                <MenuSeparator />
                <MenuItem onClick={() => props.onAction({ kind: "newCollection", name })}>
                  New collection…
                </MenuItem>
              </MenuSubPopup>
            </MenuSub>
            <MenuSeparator />
            <MenuItem
              variant="destructive"
              disabled={base.readOnly}
              onClick={() => props.onAction({ kind: "delete", name })}
            >
              Delete…
            </MenuItem>
          </MenuPopup>
        </Menu>
      </div>
    </div>
  );
}

interface ValueCellProps {
  readonly theme: Theme;
  readonly name: string;
  readonly type: DesignTokenType;
  readonly column: TokenColumn;
  readonly active: boolean;
  readonly workspacePackageFiles: ReadonlySet<string>;
  readonly onActivate: () => void;
  readonly onDone: () => void;
  readonly onEdit: TokenTableProps["onEdit"];
  readonly onOpenFile: (path: string) => void;
}

const modeField = (mode: DesignModeKey | null) => (mode === null ? {} : { mode });

const POPUP = '[role="dialog"], [role="listbox"], [role="menu"]';

/** An activated cell takes focus into its editor once, when it mounts. */
const focusFirstInput = (cell: HTMLDivElement | null) => {
  if (cell !== null && !cell.contains(document.activeElement)) cell.querySelector("input")?.focus();
};

function ValueCell(props: ValueCellProps) {
  const cell = tokenCell(props.theme, props.name, props.column.mode);
  const inherited = props.column.mode !== null && cell.own === undefined;
  const label = `${props.name} in ${props.column.label}`;
  if (!props.active) {
    return (
      <div
        role="gridcell"
        tabIndex={0}
        aria-label={label}
        className="flex min-w-0 cursor-default items-center gap-1.5 border-l border-border/40 px-3 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        onClick={props.onActivate}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === "F2") {
            event.preventDefault();
            props.onActivate();
          }
        }}
      >
        <CellDisplay cell={cell} type={props.type} inherited={inherited} />
      </div>
    );
  }
  // Text and number fields commit on blur; the colour picker and menus open popups outside.
  const leave = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Element && (event.currentTarget.contains(next) || next.closest(POPUP))) {
      return;
    }
    props.onDone();
  };
  return (
    <div
      ref={focusFirstInput}
      role="gridcell"
      aria-label={label}
      className="flex min-w-0 items-center gap-1 border-l border-border/40 px-1.5"
      onBlur={leave}
      onKeyDown={(event) => {
        if (event.key === "Escape") props.onDone();
      }}
    >
      <CellEditor {...props} cell={cell} label={label} />
    </div>
  );
}

function CellDisplay(props: {
  readonly cell: TokenCell;
  readonly type: DesignTokenType;
  readonly inherited: boolean;
}) {
  const { cell } = props;
  if (cell.shown === undefined) {
    return (
      <Text variant="meta" tone="dim">
        Not set
      </Text>
    );
  }
  const tone = props.inherited ? "dim" : "default";
  return (
    <>
      {props.type === "color" && cell.resolved !== null ? (
        <span
          aria-hidden
          className="size-3.5 shrink-0 rounded-kbd inset-ring inset-ring-white/10"
          style={{ backgroundColor: cell.resolved }}
        />
      ) : null}
      {cell.alias !== null ? (
        <Badge size="sm" variant={props.inherited ? "unavailable" : "secondary"}>
          <LinkIcon aria-hidden />
          <span className="truncate font-mono">{cell.alias.slice(2)}</span>
        </Badge>
      ) : (
        <Text variant="meta" tone={tone} mono truncate>
          {cell.shown.value}
        </Text>
      )}
      {cell.readOnly ? (
        <LockIcon aria-label="From an installed design system" className="ms-auto size-3" />
      ) : null}
    </>
  );
}

function CellEditor(props: ValueCellProps & { readonly cell: TokenCell; readonly label: string }) {
  const { cell, column, name } = props;
  const mode = column.mode;
  const value = cell.shown?.value ?? null;
  const setValue = (next: string | null, groupId?: string) => {
    if (next === null || next === value) return;
    props.onEdit(
      [{ type: "setValue", name, ...modeField(mode), value: next }],
      groupId === undefined ? undefined : { groupId },
    );
  };

  if (cell.readOnly && cell.shown !== undefined) {
    const path = cell.shown.path;
    return (
      <>
        <Text variant="meta" tone="muted" mono truncate>
          {value}
        </Text>
        <span className="flex-1" />
        <Menu>
          <MenuTrigger
            render={<Button variant="ghost-muted" size="icon-micro" />}
            aria-label={`${props.label} is read-only`}
          >
            <LockIcon aria-hidden />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem
              onClick={() =>
                props.onEdit([
                  {
                    type: "setValue",
                    name,
                    ...modeField(mode),
                    value: cell.shown!.value,
                    override: true,
                  },
                ])
              }
            >
              Override here
            </MenuItem>
            {props.workspacePackageFiles.has(path) ? (
              <MenuItem onClick={() => props.onOpenFile(path)}>
                <ExternalLinkIcon aria-hidden />
                Edit in design system
              </MenuItem>
            ) : null}
          </MenuPopup>
        </Menu>
      </>
    );
  }

  const picker = (
    <TokenPicker
      candidates={aliasTargets(props.theme, name)}
      value={cell.alias}
      label={cell.alias === null ? `Use a token for ${props.label}` : `Change token`}
      trigger={
        cell.alias === null ? (
          <Button variant="ghost-muted" size="icon-micro" />
        ) : (
          <Badge render={<button type="button" />} size="sm" />
        )
      }
      onPick={(target) => props.onEdit([{ type: "setAlias", name, ...modeField(mode), target }])}
    >
      {cell.alias === null ? (
        <LinkIcon aria-hidden />
      ) : (
        <>
          <LinkIcon aria-hidden />
          <span className="truncate font-mono">{cell.alias.slice(2)}</span>
        </>
      )}
    </TokenPicker>
  );

  const reset =
    mode !== null && cell.own !== undefined ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost-muted"
              size="icon-micro"
              aria-label={`Reset ${props.label} to the base value`}
              onClick={() => props.onEdit([{ type: "clearValue", name, mode }])}
            />
          }
        >
          <RotateCcwIcon aria-hidden />
        </TooltipTrigger>
        <TooltipPopup>Use the base value</TooltipPopup>
      </Tooltip>
    ) : null;

  if (cell.alias !== null) {
    return (
      <>
        <span className="flex min-w-0 flex-1">{picker}</span>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost-muted"
                size="icon-micro"
                aria-label={`Detach ${props.label} from ${cell.alias}`}
                onClick={() => props.onEdit([{ type: "detachAlias", name, ...modeField(mode) }])}
              />
            }
          >
            <UnlinkIcon aria-hidden />
          </TooltipTrigger>
          <TooltipPopup>Detach: use the value it points at</TooltipPopup>
        </Tooltip>
        {reset}
      </>
    );
  }

  return (
    <>
      <span className="flex min-w-0 flex-1">
        <ValueField
          type={props.type}
          label={props.label}
          value={value}
          onCommit={(next, groupId) => {
            setValue(next, groupId);
            if (props.type !== "color" || hexColor(value) === null) props.onDone();
          }}
        />
      </span>
      {picker}
      {reset}
    </>
  );
}

/** The editor for a value's type: colour picker for hex, number fields, else text. */
function ValueField(props: {
  readonly type: DesignTokenType;
  readonly label: string;
  readonly value: string | null;
  readonly onCommit: (value: string | null, groupId?: string) => void;
}) {
  if (props.type === "color" && hexColor(props.value) !== null) {
    return (
      <CssColorField
        ariaLabel={props.label}
        value={props.value}
        mixed={false}
        editable
        openGroup={randomUUID}
        // The swatch previews the drag; the theme gets one edit on release.
        onPreview={() => undefined}
        onEndPreview={() => undefined}
        onCommit={props.onCommit}
      />
    );
  }
  if (props.type === "length" || props.type === "number") {
    return (
      <CssNumberField
        label=""
        ariaLabel={props.label}
        value={props.value}
        mixed={false}
        editable
        unit={props.type === "number" ? "" : "px"}
        step={props.type === "number" ? 0.1 : 1}
        onPreview={() => undefined}
        onCommit={(next) => props.onCommit(next)}
      />
    );
  }
  return (
    <CssTextField
      ariaLabel={props.label}
      value={props.value}
      mixed={false}
      editable
      onCommit={props.onCommit}
    />
  );
}
