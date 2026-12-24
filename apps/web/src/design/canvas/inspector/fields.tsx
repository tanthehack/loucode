// The inspector's field controls (Paper "Field", "ColorField", "Select"), bound to CSS values.
// Number fields scrub by dragging their label and commit once on release; colour pickers commit
// with one groupId per open, so each is one undo step.
import { RotateCcwIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "../../../components/ui/button";
import {
  ColorField,
  ColorFieldInput,
  ColorFieldSwatch,
  ColorHueSlider,
  ColorSaturationValuePlane,
} from "../../../components/ui/color-picker";
import { Input } from "../../../components/ui/input";
import {
  NumberField,
  NumberFieldGroup,
  NumberFieldInput,
  NumberFieldScrub,
  NumberFieldUnit,
} from "../../../components/ui/number-field";
import { Popover, PopoverPopup, PopoverTrigger } from "../../../components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { StatusDot } from "../../../components/ui/status-dot";
import { Text } from "../../../components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../../components/ui/tooltip";
import { hexToHsv, hsvToHex, type HsvColor } from "../../../lib/color";
import { formatLength, hexColor, numberDisplay } from "./fieldValues";

/** The marks after a field: the agent's violet dot, and reset when this target overrides it. */
export function FieldMarks(props: {
  readonly agent?: boolean;
  readonly onReset?: (() => void) | undefined;
  readonly label: string;
}) {
  return (
    <>
      {props.agent ? <StatusDot tone="agent" label="Changed in the agent's last turn" /> : null}
      {props.onReset ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost-muted"
                size="icon-micro"
                aria-label={`Reset ${props.label}`}
                onClick={props.onReset}
              />
            }
          >
            <RotateCcwIcon aria-hidden />
          </TooltipTrigger>
          <TooltipPopup>Set here. Reset to the inherited value.</TooltipPopup>
        </Tooltip>
      ) : null}
    </>
  );
}

/** A label beside a control that has none of its own (selects, toggles, text). */
export function FieldRow(props: {
  readonly label: string;
  readonly children: ReactNode;
  readonly marks?: ReactNode;
}) {
  return (
    <div className="grid min-h-7 grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-2">
      <Text variant="meta" tone="muted" truncate>
        {props.label}
      </Text>
      <div className="flex min-w-0 items-center">{props.children}</div>
      <div className="flex items-center gap-1 empty:hidden">{props.marks}</div>
    </div>
  );
}

export interface CssFieldProps {
  /** Short label inside the field (W, G) or a 12px icon; dragging it scrubs. */
  readonly label: ReactNode;
  readonly ariaLabel: string;
  readonly value: string | null;
  readonly mixed: boolean;
  /** False for a form the control can't edit; the CSS tab can. */
  readonly editable: boolean;
  readonly disabled?: boolean;
  /** The unit an unset field writes. */
  readonly unit?: string;
  readonly min?: number;
  readonly step?: number;
  readonly marks?: ReactNode;
  /** During a scrub: preview this value. */
  readonly onPreview: (value: string) => void;
  /** Null clears the value at the target. `scrub` is set when a drag ends. */
  readonly onCommit: (value: string | null, scrub: boolean) => void;
}

/** A CSS length as a Paper inspector field. Tokens, `auto` and `calc()` show as text instead. */
export function CssNumberField(props: CssFieldProps) {
  const unit = props.unit ?? "px";
  const display = numberDisplay(props.value, { mixed: props.mixed, unit });
  const [draft, setDraft] = useState<number | null | undefined>(undefined);
  if (display.kind === "text" || !props.editable) {
    return (
      <CssTextField
        ariaLabel={props.ariaLabel}
        prefix={props.label}
        value={display.kind === "text" ? display.text : props.value}
        mixed={props.mixed}
        editable={props.editable}
        disabled={props.disabled}
        marks={props.marks}
        onCommit={(value) => props.onCommit(value, false)}
      />
    );
  }
  const amount = display.kind === "number" ? display.amount : null;
  const shownUnit = display.kind === "number" ? display.unit : unit;
  return (
    <NumberField
      size="inspector"
      value={draft === undefined ? amount : draft}
      min={props.min}
      step={props.step ?? 1}
      disabled={props.disabled}
      onValueChange={(next, details) => {
        setDraft(next);
        if (details.reason === "scrub" && next !== null) {
          props.onPreview(formatLength(next, shownUnit));
        }
      }}
      onValueCommitted={(next, details) => {
        setDraft(undefined);
        props.onCommit(
          next === null ? null : formatLength(next, shownUnit),
          details.reason === "scrub",
        );
      }}
    >
      <NumberFieldGroup>
        <NumberFieldScrub>{props.label}</NumberFieldScrub>
        <NumberFieldInput
          aria-label={props.ariaLabel}
          placeholder={display.kind === "mixed" ? "Mixed" : undefined}
          // The number field commits on blur only; Enter commits here and keeps focus.
          onKeyDown={(event) => {
            if (event.key !== "Enter" || draft === undefined) return;
            setDraft(undefined);
            props.onCommit(draft === null ? null : formatLength(draft, shownUnit), false);
          }}
        />
        {shownUnit && display.kind !== "mixed" ? (
          <NumberFieldUnit>{shownUnit}</NumberFieldUnit>
        ) : null}
        {props.marks}
      </NumberFieldGroup>
    </NumberField>
  );
}

/** Any CSS value as typed text. Commits on Enter or blur; Escape reverts. */
export function CssTextField(props: {
  readonly ariaLabel: string;
  readonly value: string | null;
  readonly mixed: boolean;
  readonly editable: boolean;
  readonly disabled?: boolean | undefined;
  readonly prefix?: ReactNode;
  readonly placeholder?: string;
  readonly marks?: ReactNode;
  readonly onCommit: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = props.value ?? "";
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const next = draft.trim();
    if (next !== shown.trim()) props.onCommit(next === "" ? null : next);
  };
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      {props.prefix ? (
        <Text variant="meta" tone="muted">
          {props.prefix}
        </Text>
      ) : null}
      <Input
        size="compact"
        aria-label={props.ariaLabel}
        value={draft ?? shown}
        readOnly={!props.editable}
        disabled={props.disabled}
        placeholder={
          props.mixed ? "Mixed" : !props.editable ? "Edit in the CSS tab" : props.placeholder
        }
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape" && draft !== null) {
            event.preventDefault();
            setDraft(null);
          }
        }}
      />
      {props.marks}
    </div>
  );
}

/**
 * A colour as Paper's ColorField. Hex values get the picker; a token or any other colour is
 * edited as text. One open of the picker is one undo step (`groupId` from `openGroup`).
 */
export function CssColorField(props: {
  readonly ariaLabel: string;
  readonly value: string | null;
  readonly mixed: boolean;
  readonly editable: boolean;
  readonly disabled?: boolean;
  readonly marks?: ReactNode;
  readonly openGroup: () => string;
  readonly onPreview: (hex: string) => void;
  readonly onEndPreview: () => void;
  readonly onCommit: (value: string | null, groupId?: string) => void;
}) {
  const hex = hexColor(props.value);
  const [picking, setPicking] = useState<{
    readonly groupId: string;
    readonly hsv: HsvColor;
    readonly sent: string;
  } | null>(null);
  if (!props.mixed && props.value !== null && hex === null) {
    return (
      <CssTextField
        ariaLabel={props.ariaLabel}
        value={props.value}
        mixed={false}
        editable={props.editable}
        disabled={props.disabled}
        marks={props.marks}
        onCommit={(value) => props.onCommit(value)}
      />
    );
  }
  const current = picking ? hsvToHex(picking.hsv.h, picking.hsv.s, picking.hsv.v) : hex;
  const change = (hsv: HsvColor) => {
    if (!picking) return;
    setPicking({ ...picking, hsv });
    props.onPreview(hsvToHex(hsv.h, hsv.s, hsv.v));
  };
  const send = () => {
    if (!picking) return;
    const next = hsvToHex(picking.hsv.h, picking.hsv.s, picking.hsv.v);
    if (next === picking.sent) return;
    props.onCommit(next, picking.groupId);
    setPicking({ ...picking, sent: next });
  };
  return (
    <ColorField disabled={props.disabled === true || !props.editable}>
      <Popover
        open={picking !== null}
        onOpenChange={(open) => {
          if (open) {
            const start = hex ?? "#000000";
            setPicking({ groupId: props.openGroup(), hsv: hexToHsv(start), sent: start });
            return;
          }
          send();
          setPicking(null);
          props.onEndPreview();
        }}
      >
        <PopoverTrigger
          render={
            <ColorFieldSwatch
              color={current ?? "transparent"}
              aria-label={`Pick ${props.ariaLabel.toLowerCase()}`}
            />
          }
        />
        <PopoverPopup align="start">
          {picking ? (
            <div className="flex w-56 flex-col gap-3">
              <ColorSaturationValuePlane
                label={props.ariaLabel}
                value={picking.hsv}
                onChange={change}
                onInteractionEnd={send}
              />
              <ColorHueSlider
                label={`${props.ariaLabel} hue`}
                value={picking.hsv.h}
                onChange={(h) => change({ ...picking.hsv, h })}
                onInteractionEnd={send}
              />
            </div>
          ) : null}
        </PopoverPopup>
      </Popover>
      <ColorFieldInput
        aria-label={`${props.ariaLabel} hex`}
        value={current ?? ""}
        placeholder={props.mixed ? "Mixed" : "None"}
        onValueChange={(next) => props.onCommit(next)}
      />
      {props.marks}
    </ColorField>
  );
}

/** A keyword property as a compact select. Unknown values show as they're written. */
export function CssSelectField(props: {
  readonly ariaLabel: string;
  readonly value: string | null;
  readonly mixed: boolean;
  readonly editable: boolean;
  readonly disabled?: boolean;
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  readonly placeholder?: string;
  readonly onCommit: (value: string) => void;
}) {
  const value = props.value?.trim().toLowerCase() ?? null;
  const option = props.options.find((entry) => entry.value === value);
  return (
    <Select
      value={option ? option.value : null}
      disabled={props.disabled === true || !props.editable}
      onValueChange={(next) => {
        if (next !== null && next !== value) props.onCommit(String(next));
      }}
    >
      <SelectTrigger size="compact" aria-label={props.ariaLabel}>
        <SelectValue>
          {props.mixed ? "Mixed" : (option?.label ?? props.value ?? props.placeholder ?? "Auto")}
        </SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {props.options.map((entry) => (
          <SelectItem key={entry.value} value={entry.value}>
            {entry.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}
