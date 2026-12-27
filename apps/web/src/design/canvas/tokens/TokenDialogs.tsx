// The Tokens view's dialogs: create, rename and delete a token, add and remove a mode, and name
// a collection. Each one submits through the view, which sends the edit.
import {
  DESIGN_TOKEN_TYPES,
  type DesignModeKey,
  type DesignTokenType,
  type DesignTokenUsage,
} from "@t3tools/contracts/designCanvas";
import { automaticCollectionFor, type TokenCollection } from "@t3tools/design-core/collections";
import { findMode, type Theme, type ThemeModeGroup } from "@t3tools/design-core/theme";
import { useState, type ReactNode } from "react";

import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Text } from "../../../components/ui/text";
import { TokenPicker } from "./TokenPicker";

const TOKEN_NAME = /^--[A-Za-z_][A-Za-z0-9_-]*$/;
const MODE_NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const MODE_VALUE = /^[A-Za-z0-9_-]+$/;

const TYPE_LABELS: Record<DesignTokenType, string> = {
  color: "Colour",
  length: "Length",
  number: "Number",
  font: "Font",
  shadow: "Shadow",
  other: "Other",
};

const TYPE_DEFAULTS: Record<DesignTokenType, string> = {
  color: "#000000",
  length: "1rem",
  number: "1",
  font: "system-ui, sans-serif",
  shadow: "0 1px 2px rgb(0 0 0 / 10%)",
  other: "",
};

function FormDialog(props: {
  readonly title: string;
  readonly description?: ReactNode;
  readonly submitLabel: string;
  readonly destructive?: boolean;
  readonly valid: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
  readonly children?: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !props.busy) props.onClose();
      }}
    >
      <DialogPopup showCloseButton={!props.busy}>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (props.valid && !props.busy) props.onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{props.title}</DialogTitle>
            {props.description ? <DialogDescription>{props.description}</DialogDescription> : null}
          </DialogHeader>
          {props.children ? (
            <DialogPanel>
              <div className="space-y-3">{props.children}</div>
            </DialogPanel>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={props.busy} onClick={props.onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={props.destructive ? "destructive" : "default"}
              disabled={props.busy || !props.valid}
            >
              {props.submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

function Field(props: {
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <Text variant="label">{props.label}</Text>
      {props.children}
      {props.hint ? (
        <Text variant="caption" tone="destructive" render={<p />}>
          {props.hint}
        </Text>
      ) : null}
    </label>
  );
}

function nameProblem(theme: Theme, name: string, current?: string): string | undefined {
  if (name === current) return undefined;
  if (!TOKEN_NAME.test(name)) return "Start with -- and use letters, digits, - or _.";
  if (theme.tokens.has(name)) return "A token with this name already exists.";
  return undefined;
}

export function CreateTokenDialog(props: {
  readonly theme: Theme;
  readonly collections: ReadonlyArray<TokenCollection>;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onCreate: (token: {
    readonly name: string;
    readonly value: string;
    readonly type: DesignTokenType;
    readonly collectionId: string | null;
  }) => void;
}) {
  const [name, setName] = useState("--");
  const [type, setType] = useState<DesignTokenType>("color");
  const [value, setValue] = useState(TYPE_DEFAULTS.color);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const problem = name === "--" ? undefined : nameProblem(props.theme, name);
  const automatic = TOKEN_NAME.test(name) ? automaticCollectionFor(props.theme, name, type) : null;
  const chosen = collectionId ?? automatic;
  const collectionName = (id: string | null) =>
    props.collections.find((collection) => collection.id === id)?.name ?? id ?? "Automatic";
  return (
    <FormDialog
      title="New token"
      description="Adds the token to the theme file, after the others of its collection."
      submitLabel="Create token"
      valid={problem === undefined && TOKEN_NAME.test(name) && value.trim() !== ""}
      busy={props.busy}
      onClose={props.onClose}
      onSubmit={() =>
        props.onCreate({
          name,
          value: value.trim(),
          type,
          collectionId: collectionId === automatic ? null : collectionId,
        })
      }
    >
      <Field label="Name" {...(problem ? { hint: problem } : {})}>
        <Input
          autoFocus
          value={name}
          spellCheck={false}
          onChange={(event) => setName(event.target.value.trim())}
        />
      </Field>
      <Field label="Type">
        <Select
          value={type}
          onValueChange={(next) => {
            if (next === null) return;
            const nextType = next as DesignTokenType;
            if (value === TYPE_DEFAULTS[type]) setValue(TYPE_DEFAULTS[nextType]);
            setType(nextType);
          }}
        >
          <SelectTrigger aria-label="Type">
            <SelectValue>{TYPE_LABELS[type]}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {DESIGN_TOKEN_TYPES.map((entry) => (
              <SelectItem key={entry} value={entry}>
                {TYPE_LABELS[entry]}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </Field>
      <Field label="Collection">
        <Select
          value={chosen ?? ""}
          onValueChange={(next) => {
            if (typeof next === "string") setCollectionId(next);
          }}
        >
          <SelectTrigger aria-label="Collection">
            <SelectValue>{collectionName(chosen)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {automatic !== null &&
            !props.collections.some((collection) => collection.id === automatic) ? (
              <SelectItem value={automatic}>{collectionName(automatic)}</SelectItem>
            ) : null}
            {props.collections.map((collection) => (
              <SelectItem key={collection.id} value={collection.id}>
                {collection.name}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </Field>
      <Field label="Base value">
        <Input
          value={value}
          spellCheck={false}
          onChange={(event) => setValue(event.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

export function RenameTokenDialog(props: {
  readonly theme: Theme;
  readonly name: string;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onRename: (newName: string) => void;
}) {
  const [name, setName] = useState(props.name);
  const problem = nameProblem(props.theme, name, props.name);
  return (
    <FormDialog
      title={`Rename ${props.name}`}
      description="Updates the theme files, design.json and every design frame that uses it. Code files that still use the old name are listed afterwards."
      submitLabel="Rename"
      valid={problem === undefined && name !== props.name}
      busy={props.busy}
      onClose={props.onClose}
      onSubmit={() => props.onRename(name)}
    >
      <Field label="New name" {...(problem ? { hint: problem } : {})}>
        <Input
          autoFocus
          value={name}
          spellCheck={false}
          onChange={(event) => setName(event.target.value.trim())}
        />
      </Field>
    </FormDialog>
  );
}

export function DeleteTokenDialog(props: {
  readonly name: string;
  /** Other tokens whose values use it. */
  readonly tokenUsers: ReadonlyArray<string>;
  /** Frames that use it, when the server refused the delete. */
  readonly frameUsages: ReadonlyArray<DesignTokenUsage> | null;
  readonly replacements: ReadonlyArray<string>;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onDelete: (replaceWith: string | null) => void;
}) {
  const [replaceWith, setReplaceWith] = useState<string | null>(null);
  const used = props.tokenUsers.length > 0 || (props.frameUsages?.length ?? 0) > 0;
  const frameCount = props.frameUsages?.length ?? 0;
  return (
    <FormDialog
      title={`Delete ${props.name}`}
      description={
        used
          ? "It's still in use. Choose a token to replace it with; everything that used it will point at that one."
          : "Removes it from every mode in the theme files."
      }
      submitLabel={replaceWith ? "Replace and delete" : "Delete"}
      destructive
      valid={!used || replaceWith !== null}
      busy={props.busy}
      onClose={props.onClose}
      onSubmit={() => props.onDelete(replaceWith)}
    >
      {used ? (
        <>
          {props.tokenUsers.length > 0 ? (
            <Text variant="meta" tone="muted" render={<p />}>
              Used by{" "}
              {props.tokenUsers.length === 1 ? "1 token" : `${props.tokenUsers.length} tokens`}:{" "}
              <span className="font-mono">{props.tokenUsers.slice(0, 6).join(", ")}</span>
              {props.tokenUsers.length > 6 ? "…" : ""}
            </Text>
          ) : null}
          {frameCount > 0 ? (
            <Text variant="meta" tone="muted" render={<p />}>
              Used in {frameCount === 1 ? "1 frame" : `${frameCount} frames`}.
            </Text>
          ) : null}
          <Field label="Replace with">
            <TokenPicker
              candidates={props.replacements}
              value={replaceWith}
              label="Replace with"
              trigger={<Button type="button" variant="secondary" size="sm" />}
              onPick={setReplaceWith}
            >
              <span className="font-mono">{replaceWith ?? "Choose a token"}</span>
            </TokenPicker>
          </Field>
        </>
      ) : null}
    </FormDialog>
  );
}

const NEW_CLASS = "new-class";
const NEW_ATTRIBUTE = "new-attribute";

/** A new mode: a value in an attribute group, a new class, or a new attribute. */
export function AddModeDialog(props: {
  readonly theme: Theme;
  readonly group: ThemeModeGroup | null;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onAdd: (mode: DesignModeKey) => void;
}) {
  const attributeGroups = props.theme.groups.filter((group) => group.kind === "attribute");
  const [target, setTarget] = useState(props.group?.key ?? NEW_CLASS);
  const [name, setName] = useState("");
  const [attribute, setAttribute] = useState("data-theme");
  const group = attributeGroups.find((candidate) => candidate.key === target);
  const key: DesignModeKey | null =
    target === NEW_CLASS
      ? MODE_NAME.test(name)
        ? `.${name}`
        : null
      : MODE_VALUE.test(name) && (group?.attribute ?? attribute).match(MODE_NAME)
        ? `[${group?.attribute ?? attribute}=${name}]`
        : null;
  const exists = key !== null && findMode(props.theme, key) !== undefined;
  const targetLabel =
    target === NEW_CLASS
      ? "New class"
      : target === NEW_ATTRIBUTE
        ? "New attribute"
        : (group?.label ?? target);
  return (
    <FormDialog
      title="Add a mode"
      description="Adds an empty block for it to the theme. Every token shows its base value there until you set one."
      submitLabel="Add mode"
      valid={key !== null && !exists}
      busy={props.busy}
      onClose={props.onClose}
      onSubmit={() => {
        if (key !== null) props.onAdd(key);
      }}
    >
      <Field label="Group">
        <Select
          value={target}
          onValueChange={(next) => {
            if (typeof next === "string") setTarget(next);
          }}
        >
          <SelectTrigger aria-label="Group">
            <SelectValue>{targetLabel}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {attributeGroups.map((entry) => (
              <SelectItem key={entry.key} value={entry.key}>
                {entry.label}
              </SelectItem>
            ))}
            <SelectItem value={NEW_CLASS}>New class</SelectItem>
            <SelectItem value={NEW_ATTRIBUTE}>New attribute</SelectItem>
          </SelectPopup>
        </Select>
      </Field>
      {target === NEW_ATTRIBUTE ? (
        <Field label="Attribute">
          <Input
            value={attribute}
            spellCheck={false}
            onChange={(event) => setAttribute(event.target.value.trim())}
          />
        </Field>
      ) : null}
      <Field
        label={target === NEW_CLASS ? "Class name" : "Value"}
        {...(exists ? { hint: "That mode already exists." } : {})}
      >
        <Input
          autoFocus
          value={name}
          spellCheck={false}
          placeholder={target === NEW_CLASS ? "dark" : "ocean"}
          onChange={(event) => setName(event.target.value.trim())}
        />
      </Field>
    </FormDialog>
  );
}

export function RemoveModeDialog(props: {
  readonly label: string;
  readonly framesUsing: number;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onRemove: () => void;
}) {
  return (
    <FormDialog
      title={`Remove ${props.label}`}
      description={
        props.framesUsing === 0
          ? "Removes its block from the theme. No frames on this page use it."
          : `Removes its block from the theme. ${props.framesUsing === 1 ? "1 frame on this page still uses" : `${props.framesUsing} frames on this page still use`} it; they're left as they are, and the mode does nothing there.`
      }
      submitLabel="Remove mode"
      destructive
      valid
      busy={props.busy}
      onClose={props.onClose}
      onSubmit={props.onRemove}
    />
  );
}

export function CollectionNameDialog(props: {
  readonly title: string;
  readonly initial: string;
  readonly submitLabel: string;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSave: (name: string) => void;
}) {
  const [name, setName] = useState(props.initial);
  const trimmed = name.trim();
  return (
    <FormDialog
      title={props.title}
      description="Saved in design/design.json. The theme files don't change."
      submitLabel={props.submitLabel}
      valid={trimmed.length > 0 && trimmed.length <= 80 && trimmed !== props.initial}
      busy={props.busy}
      onClose={props.onClose}
      onSubmit={() => props.onSave(trimmed)}
    >
      <Field label="Name">
        <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
    </FormDialog>
  );
}
