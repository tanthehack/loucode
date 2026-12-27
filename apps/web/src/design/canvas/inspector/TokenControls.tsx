// Tokens in inspector fields (ADR 0037): a picker filtered to the property's token types, a chip
// for a `var(--x)` value with its value in the node's modes, Detach, and "Create token from this
// value". Every write goes through the field's normal commit, so it's one undo step like any edit.
import type { DesignModeKey, DesignTokenEdit } from "@t3tools/contracts/designCanvas";
import { themeCollections, type TokenCollection } from "@t3tools/design-core/collections";
import { themeTokenType, type Theme } from "@t3tools/design-core/theme";
import { tokenTypesForProperty } from "@t3tools/design-core/tokenTypes";
import { HexagonIcon, PlusIcon, UnlinkIcon } from "lucide-react";
import { useState, type ReactElement, type ReactNode } from "react";

import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { ColorField, ColorFieldSwatch } from "../../../components/ui/color-picker";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxStatus,
  ComboboxTrigger,
} from "../../../components/ui/combobox";
import { Input } from "../../../components/ui/input";
import { Popover, PopoverPopup } from "../../../components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Text } from "../../../components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../../components/ui/tooltip";
import {
  createTokenEdit,
  filterTokens,
  normalizeTokenName,
  resolveTokenIn,
  tokenChip,
  tokenNameProblem,
  tokenNamePrefix,
  tokensForProperty,
  tokenValue,
} from "./tokenValues";

/** What the inspector knows about the project's tokens for the selected node. */
export interface InspectorTokens {
  readonly theme: Theme;
  /** The modes on at the selected node, weakest first, for resolving token values. */
  readonly modes: ReadonlyArray<DesignModeKey>;
  /** With design.json's overrides; the automatic ones when absent. */
  readonly collections?: ReadonlyArray<TokenCollection>;
  /** Resolves false when the theme edit failed (the caller says why). Absent: no creating. */
  readonly createToken?: (edit: DesignTokenEdit) => Promise<boolean>;
}

/** One field's value and how to write a new one. */
export interface TokenTarget {
  readonly property: string;
  readonly value: string | null;
  readonly ariaLabel: string;
  readonly onCommit: (value: string) => void;
}

const ALL_TYPES = tokenTypesForProperty("--any").size;

/** Whether a property's field offers tokens: those that take any type (grid templates) don't. */
export const takesTokens = (property: string) => tokenTypesForProperty(property).size < ALL_TYPES;

/** The token chip a field shows instead of its control, or null when the value isn't a token. */
export function chipFor(tokens: InspectorTokens | null, value: string | null) {
  return tokens ? tokenChip(tokens.theme, value, tokens.modes) : null;
}

const RENDER_LIMIT = 200;
const NO_NAMES: ReadonlyArray<string> = [];

/** The token list, searchable; `trigger` opens it. Picking writes `var(--name)`. */
function TokenPicker(props: {
  readonly tokens: InspectorTokens;
  readonly target: TokenTarget;
  readonly trigger: ReactElement;
  readonly selected: string | null;
}) {
  const { tokens, target } = props;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  // Typing every token is only worth it while the list is open.
  const names = open ? tokensForProperty(tokens.theme, target.property) : NO_NAMES;
  const filtered = filterTokens(names, query);
  const shown = filtered.slice(0, RENDER_LIMIT);
  const canCreate =
    tokens.createToken !== undefined && target.value !== null && props.selected === null;
  return (
    <span ref={setAnchor} className="flex min-w-0 items-center">
      <Combobox
        items={names}
        filteredItems={filtered}
        value={props.selected}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
        onValueChange={(name) => {
          if (typeof name === "string" && name !== props.selected) {
            target.onCommit(tokenValue(name));
          }
        }}
      >
        <ComboboxTrigger render={props.trigger} />
        <ComboboxPopup align="end" className="w-64">
          <ComboboxSearchInput
            placeholder="Search tokens"
            aria-label={`Search tokens for ${target.ariaLabel.toLowerCase()}`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <ComboboxEmpty>No matching tokens.</ComboboxEmpty>
          <ComboboxList className="max-h-64">
            {shown.map((name) => (
              <ComboboxItem key={name} value={name}>
                <TokenRow theme={tokens.theme} name={name} modes={tokens.modes} />
              </ComboboxItem>
            ))}
          </ComboboxList>
          {filtered.length > RENDER_LIMIT ? (
            <ComboboxStatus>
              {`${filtered.length - RENDER_LIMIT} more. Type to narrow the list.`}
            </ComboboxStatus>
          ) : null}
          {canCreate ? (
            <div className="border-t border-border p-1">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => {
                  setOpen(false);
                  setCreating(true);
                }}
              >
                <PlusIcon aria-hidden />
                Create token from this value
              </Button>
            </div>
          ) : null}
        </ComboboxPopup>
      </Combobox>
      {creating && target.value !== null ? (
        <CreateTokenPopover
          tokens={tokens}
          target={{ ...target, value: target.value }}
          anchor={anchor}
          onClose={() => setCreating(false)}
        />
      ) : null}
    </span>
  );
}

function TokenRow(props: {
  readonly theme: Theme;
  readonly name: string;
  readonly modes: ReadonlyArray<DesignModeKey>;
}) {
  const resolved = resolveTokenIn(props.theme, props.name, props.modes);
  const color = themeTokenType(props.theme, props.name) === "color";
  return (
    <>
      {color ? (
        <ColorFieldSwatch render={<span aria-hidden />} color={resolved ?? "transparent"} />
      ) : null}
      <Text variant="meta" truncate>
        {props.name.slice(2)}
      </Text>
      <Text variant="caption" tone="dim" mono truncate>
        {resolved ?? "missing"}
      </Text>
    </>
  );
}

/** The trailing button on a field whose value isn't a token: opens the picker. */
export function TokenPickerButton(props: {
  readonly tokens: InspectorTokens;
  readonly target: TokenTarget;
}) {
  return (
    <TokenPicker
      tokens={props.tokens}
      target={props.target}
      selected={null}
      trigger={
        <Button
          variant="ghost-muted"
          size="icon-micro"
          aria-label={`Use a token for ${props.target.ariaLabel.toLowerCase()}`}
        >
          <HexagonIcon aria-hidden />
        </Button>
      }
    />
  );
}

/**
 * A field set to a token: the token's name (click to pick another), its value in the node's
 * modes, and Detach, which writes that value instead.
 */
export function TokenChipField(props: {
  readonly tokens: InspectorTokens;
  readonly target: TokenTarget;
  /** The field's short label (W, G) when it has no row label. */
  readonly label?: ReactNode;
  readonly marks?: ReactNode;
  readonly disabled?: boolean;
}) {
  const { tokens, target } = props;
  const chip = tokenChip(tokens.theme, target.value, tokens.modes);
  if (chip === null) return null;
  const color = themeTokenType(tokens.theme, chip.name) === "color";
  const missing = !tokens.theme.tokens.has(chip.name);
  return (
    <ColorField disabled={props.disabled === true}>
      {props.label ? (
        <Text variant="meta" tone="muted">
          {props.label}
        </Text>
      ) : null}
      {color && chip.resolved !== null ? (
        <ColorFieldSwatch render={<span aria-hidden />} color={chip.resolved} />
      ) : null}
      <TokenPicker
        tokens={tokens}
        target={target}
        selected={chip.name}
        trigger={
          <Badge
            variant={missing ? "warning" : "secondary"}
            render={<button type="button" />}
            aria-label={`${target.ariaLabel}: token ${chip.name}. Pick another token`}
          >
            {chip.name.slice(2)}
          </Badge>
        }
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <Text variant="caption" tone="dim" mono truncate>
              {chip.resolved ?? "Not in the theme"}
            </Text>
          }
        />
        <TooltipPopup>
          {chip.resolved === null
            ? `${chip.name} isn't in the theme.`
            : `${chip.name} is ${chip.resolved} here.`}
        </TooltipPopup>
      </Tooltip>
      <span className="ms-auto flex items-center gap-1">
        {chip.resolved !== null ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost-muted"
                  size="icon-micro"
                  aria-label={`Detach ${chip.name} from ${target.ariaLabel.toLowerCase()}`}
                  onClick={() => target.onCommit(chip.resolved!)}
                />
              }
            >
              <UnlinkIcon aria-hidden />
            </TooltipTrigger>
            <TooltipPopup>Detach: use the value instead of the token.</TooltipPopup>
          </Tooltip>
        ) : null}
        {props.marks}
      </span>
    </ColorField>
  );
}

const AUTOMATIC = "automatic";

/** Names the new token and its collection, creates it, then points the field at it. */
function CreateTokenPopover(props: {
  readonly tokens: InspectorTokens;
  readonly target: TokenTarget & { readonly value: string };
  readonly anchor: HTMLElement | null;
  readonly onClose: () => void;
}) {
  const { tokens, target } = props;
  const [name, setName] = useState(() => tokenNamePrefix(target.property));
  const [collection, setCollection] = useState(AUTOMATIC);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const problem = tokenNameProblem(tokens.theme, name);
  const collections = tokens.collections ?? themeCollections(tokens.theme);
  const create = async () => {
    setTouched(true);
    if (problem !== null || saving) return;
    setSaving(true);
    const edit = createTokenEdit(name, target.value, collection === AUTOMATIC ? null : collection);
    const created = (await tokens.createToken?.(edit)) ?? false;
    setSaving(false);
    if (!created) return;
    target.onCommit(tokenValue(normalizeTokenName(name)));
    props.onClose();
  };
  return (
    <Popover
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <PopoverPopup anchor={props.anchor} align="end" width="sm">
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <div className="flex flex-col gap-1">
            <Text variant="label" tone="strong">
              New token
            </Text>
            <Text variant="caption" tone="muted" mono truncate>
              {target.value}
            </Text>
          </div>
          <div className="flex flex-col gap-1">
            <Text variant="meta" tone="muted" render={<label htmlFor="design-new-token-name" />}>
              Name
            </Text>
            <Input
              id="design-new-token-name"
              size="compact"
              autoFocus
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              onBlur={() => setTouched(true)}
            />
            {touched && problem !== null ? (
              <Text variant="caption" tone="destructive">
                {problem}
              </Text>
            ) : null}
          </div>
          <div className="flex flex-col gap-1">
            <Text variant="meta" tone="muted">
              Collection
            </Text>
            <Select
              value={collection}
              onValueChange={(next) => setCollection(String(next ?? AUTOMATIC))}
            >
              <SelectTrigger size="compact" aria-label="Collection">
                <SelectValue>
                  {collection === AUTOMATIC
                    ? "From the name"
                    : (collections.find((entry) => entry.id === collection)?.name ?? collection)}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value={AUTOMATIC}>From the name</SelectItem>
                {collections.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={props.onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              Create token
            </Button>
          </div>
        </form>
      </PopoverPopup>
    </Popover>
  );
}
