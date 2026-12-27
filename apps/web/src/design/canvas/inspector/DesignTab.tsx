// The Design tab (ADR 0017): Paper's sections, driven by design-core's inspector view model.
// Each field shows its value at the view, Mixed across a selection, the violet dot when the
// agent's last turn changed it, and reset when the edit target overrides it.
import type { DesignStyleTarget } from "@t3tools/contracts/designCanvas";
import type {
  FieldView,
  InspectorView,
  SectionKey,
  SectionView,
} from "@t3tools/design-core/inspector";
import type { SizingAxis, SizingMode } from "@t3tools/design-core/edits";
import {
  Columns2Icon,
  EyeIcon,
  MoveIcon,
  PaletteIcon,
  PlusIcon,
  SquareDashedIcon,
  SquareIcon,
  SunIcon,
  TypeIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "../../../components/ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  DisclosureRow,
  DisclosureRowTrigger,
} from "../../../components/ui/collapsible";
import { Slider, SliderLabel, SliderValue } from "../../../components/ui/slider";
import { Toggle, ToggleGroup } from "../../../components/ui/toggle-group";
import type { InspectorActions } from "./inspectorActions";
import type { ModeChange, ModeRow } from "./modeRows";
import { ModesSection } from "./ModesSection";
import {
  chipFor,
  takesTokens,
  TokenChipField,
  TokenPickerButton,
  type InspectorTokens,
  type TokenTarget,
} from "./TokenControls";
import {
  CssColorField,
  CssNumberField,
  CssSelectField,
  CssTextField,
  FieldMarks,
  FieldRow,
} from "./fields";
import {
  insetPosition,
  layoutMode,
  opacityPercent,
  opacityValue,
  PADDING_LONGHANDS,
  paddingRows,
  parseLength,
} from "./fieldValues";

/** A selected frame itself: its place and size come from page.json. */
export interface FrameGeometry {
  readonly frameId: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number | "auto";
}

export interface DesignTabProps {
  readonly view: InspectorView;
  readonly target: DesignStyleTarget;
  readonly actions: InspectorActions;
  readonly disabled: boolean;
  /** Whether a field's property shows the agent's dot on any selected node. */
  readonly agentEdited: (field: FieldView) => boolean;
  /** Set when the selection is one frame's root. */
  readonly frame: FrameGeometry | null;
  /** The project's tokens, once the theme is read; fields then offer them (ADR 0037). */
  readonly tokens?: InspectorTokens | null;
  /** Mode rows for the selected node; absent without a theme. */
  readonly modes?: {
    readonly rows: ReadonlyArray<ModeRow>;
    readonly systemDark: boolean;
    readonly frame: boolean;
    readonly onChange: (change: ModeChange) => void;
  } | null;
}

/** A field's token chip (instead of its control) or picker button (after it). */
export interface TokenParts {
  readonly chip: ReactNode | null;
  readonly button: ReactNode | null;
}

const options = (...values: ReadonlyArray<string>) =>
  values.map((value) => ({ value, label: value }));

const SECTION_ICONS: Record<SectionKey, ReactNode> = {
  layout: <Columns2Icon />,
  position: <MoveIcon />,
  fill: <PaletteIcon />,
  stroke: <SquareIcon />,
  appearance: <SunIcon />,
  text: <TypeIcon />,
  effects: <EyeIcon />,
};

/** Fill, Stroke and Effects fold away with an add button while they're empty. */
const FOLDS_WHEN_EMPTY = new Set<SectionKey>(["fill", "stroke", "effects"]);

const isBase = (target: DesignStyleTarget) =>
  target.breakpoint === undefined && target.state === undefined;

export function DesignTab(props: DesignTabProps) {
  const [opened, setOpened] = useState<Partial<Record<SectionKey, boolean>>>({});
  const { view, actions, disabled } = props;
  const tokens = props.tokens ?? null;

  const tokenParts = (
    target: TokenTarget & { readonly mixed: boolean; readonly editable: boolean },
    label?: ReactNode,
    fieldMarks?: ReactNode,
  ): TokenParts => {
    if (!tokens || !target.editable || !takesTokens(target.property)) {
      return { chip: null, button: null };
    }
    if (!target.mixed && chipFor(tokens, target.value)) {
      return {
        chip: (
          <TokenChipField
            tokens={tokens}
            target={target}
            label={label}
            marks={fieldMarks}
            disabled={disabled}
          />
        ),
        button: null,
      };
    }
    return {
      chip: null,
      button: disabled ? null : <TokenPickerButton tokens={tokens} target={target} />,
    };
  };
  const fieldTokens = (field: FieldView, label?: ReactNode) =>
    tokenParts(
      {
        property: field.property,
        value: field.value,
        mixed: field.mixed,
        editable: field.editable,
        ariaLabel: field.label,
        onCommit: (value) => actions.commit({ [field.property]: value }),
      },
      label,
      marks(field),
    );

  const marks = (field: FieldView | undefined, extra?: ReadonlyArray<string>) =>
    field ? (
      <FieldMarks
        label={field.label}
        agent={props.agentEdited(field)}
        onReset={
          field.status === "set" && !isBase(props.target)
            ? () => actions.reset([field.property, ...(extra ?? [])])
            : undefined
        }
      />
    ) : null;

  const number = (
    field: FieldView | undefined,
    label: ReactNode,
    extra?: { readonly unit?: string; readonly min?: number; readonly step?: number },
  ) => {
    if (!field) return null;
    const parts = fieldTokens(field, label);
    if (parts.chip) return <div key={field.key}>{parts.chip}</div>;
    return (
      <CssNumberField
        key={field.key}
        label={label}
        ariaLabel={field.label}
        value={field.value}
        mixed={field.mixed}
        editable={field.editable}
        disabled={disabled}
        marks={
          <>
            {marks(field)}
            {parts.button}
          </>
        }
        {...extra}
        onPreview={(value) => actions.preview({ [field.property]: value })}
        onCommit={(value, scrub) =>
          actions.commit({ [field.property]: value }, scrub ? actions.newGroup("scrub") : undefined)
        }
      />
    );
  };

  const text = (field: FieldView | undefined, placeholder?: string) => {
    if (!field) return null;
    const parts = fieldTokens(field);
    return (
      <FieldRow
        key={field.key}
        label={field.label}
        marks={
          parts.chip ? null : (
            <>
              {marks(field)}
              {parts.button}
            </>
          )
        }
      >
        {parts.chip ?? (
          <CssTextField
            ariaLabel={field.label}
            value={field.value}
            mixed={field.mixed}
            editable={field.editable}
            disabled={disabled}
            {...(placeholder ? { placeholder } : {})}
            onCommit={(value) => actions.commit({ [field.property]: value })}
          />
        )}
      </FieldRow>
    );
  };

  const select = (field: FieldView | undefined, values: ReadonlyArray<string>) =>
    field ? (
      <FieldRow key={field.key} label={field.label} marks={marks(field)}>
        <CssSelectField
          ariaLabel={field.label}
          value={field.value}
          mixed={field.mixed}
          editable={field.editable}
          disabled={disabled}
          options={options(...values)}
          onCommit={(value) => actions.commit({ [field.property]: value })}
        />
      </FieldRow>
    ) : null;

  const color = (field: FieldView | undefined) => {
    if (!field) return null;
    const parts = fieldTokens(field);
    return (
      <FieldRow
        key={field.key}
        label={field.label}
        marks={
          parts.chip ? null : (
            <>
              {marks(field)}
              {parts.button}
            </>
          )
        }
      >
        {parts.chip ?? (
          <CssColorField
            ariaLabel={field.label}
            value={field.value}
            mixed={field.mixed}
            editable={field.editable}
            disabled={disabled}
            openGroup={() => actions.newGroup("picker")}
            onPreview={(hex) => actions.preview({ [field.property]: hex })}
            onEndPreview={actions.endPreview}
            onCommit={(value, groupId) => actions.commit({ [field.property]: value }, groupId)}
          />
        )}
      </FieldRow>
    );
  };

  const fieldsOf = (section: SectionView) => {
    const get = (key: string) => section.fields.find((field) => field.key === key);
    switch (section.key) {
      case "layout":
        return (
          <LayoutFields
            get={get}
            tokenParts={tokenParts}
            actions={actions}
            disabled={disabled}
            number={number}
            select={select}
            text={text}
            marks={marks}
          />
        );
      case "position":
        return (
          <PositionFields
            get={get}
            frame={props.frame}
            actions={actions}
            disabled={disabled}
            number={number}
            select={select}
            marks={marks}
          />
        );
      case "fill":
        return (
          <>
            {color(get("background-color"))}
            {get("background-image")?.status === "unset" ? null : text(get("background-image"))}
          </>
        );
      case "stroke":
        return (
          <>
            {color(get("border-color"))}
            <Pair>{number(get("border-width"), "W", { min: 0 })}</Pair>
            {select(get("border-style"), ["none", "solid", "dashed", "dotted", "double"])}
          </>
        );
      case "appearance": {
        const opacity = get("opacity");
        return (
          <>
            {opacity ? (
              <OpacitySlider
                field={opacity}
                disabled={disabled}
                marks={marks(opacity)}
                actions={actions}
              />
            ) : null}
            <Pair>{number(get("border-radius"), "R", { min: 0 })}</Pair>
            {select(get("mix-blend-mode"), [
              "normal",
              "multiply",
              "screen",
              "overlay",
              "darken",
              "lighten",
              "difference",
            ])}
            {select(get("overflow"), ["visible", "hidden", "clip", "auto", "scroll"])}
          </>
        );
      }
      case "text":
        return (
          <>
            {text(get("font-family"))}
            <Pair>
              {number(get("font-size"), "S", { min: 0 })}
              {number(get("line-height"), "LH", { unit: "", min: 0, step: 0.1 })}
            </Pair>
            <Pair>{number(get("letter-spacing"), "LS", { step: 0.1 })}</Pair>
            {select(get("font-weight"), [
              "100",
              "200",
              "300",
              "400",
              "500",
              "600",
              "700",
              "800",
              "900",
            ])}
            {color(get("color"))}
            {select(get("text-align"), ["start", "left", "center", "right", "end", "justify"])}
            {select(get("text-transform"), ["none", "uppercase", "lowercase", "capitalize"])}
            {select(get("text-decoration"), ["none", "underline", "line-through"])}
          </>
        );
      case "effects":
        return (
          <>
            {text(get("box-shadow"), "0 1px 2px rgb(0 0 0 / 0.2)")}
            {text(get("filter"), "blur(4px)")}
            {text(get("backdrop-filter"), "blur(12px)")}
          </>
        );
    }
  };

  return (
    <div className="flex flex-col gap-0.5 p-2">
      {props.modes ? (
        <ModesSection
          rows={props.modes.rows}
          systemDark={props.modes.systemDark}
          frame={props.modes.frame}
          disabled={disabled}
          onChange={props.modes.onChange}
        />
      ) : null}
      {view.sections.map((section, index) => {
        const folds = FOLDS_WHEN_EMPTY.has(section.key);
        const open = opened[section.key] ?? (!folds || section.hasValues);
        return (
          <Collapsible
            key={section.key}
            open={open}
            onOpenChange={(next) => setOpened({ ...opened, [section.key]: next })}
          >
            <DisclosureRow divider={index > 0 || Boolean(props.modes)}>
              <DisclosureRowTrigger
                icon={SECTION_ICONS[section.key]}
                summary={folds && !section.hasValues ? "None" : undefined}
              >
                {section.label}
              </DisclosureRowTrigger>
              {folds && !open ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Add ${section.label.toLowerCase()}`}
                  onClick={() => setOpened({ ...opened, [section.key]: true })}
                >
                  <PlusIcon />
                </Button>
              ) : null}
            </DisclosureRow>
            <CollapsiblePanel>
              <div className="flex flex-col gap-2 px-1 pt-1 pb-2">{fieldsOf(section)}</div>
            </CollapsiblePanel>
          </Collapsible>
        );
      })}
    </div>
  );
}

type Get = (key: string) => FieldView | undefined;
type Render = {
  readonly actions: InspectorActions;
  readonly disabled: boolean;
  readonly number: (
    field: FieldView | undefined,
    label: ReactNode,
    extra?: { readonly unit?: string; readonly min?: number; readonly step?: number },
  ) => ReactNode;
  readonly select: (field: FieldView | undefined, values: ReadonlyArray<string>) => ReactNode;
  readonly marks: (field: FieldView | undefined, extra?: ReadonlyArray<string>) => ReactNode;
};

function LayoutFields(
  props: Render & {
    readonly get: Get;
    readonly text: (field: FieldView | undefined) => ReactNode;
    readonly tokenParts: (
      target: TokenTarget & { readonly mixed: boolean; readonly editable: boolean },
      label?: ReactNode,
    ) => TokenParts;
  },
) {
  const { get, actions, disabled } = props;
  const display = get("display");
  const mode = layoutMode(display);
  const padding = get("padding");
  const rows = padding && !padding.mixed ? paddingRows(padding.value) : null;
  const side = (
    label: ReactNode,
    name: string,
    value: string,
    longhands: ReadonlyArray<string>,
  ) => {
    if (!padding) return null;
    const parts = props.tokenParts(
      {
        property: longhands[0]!,
        value,
        mixed: padding.mixed,
        editable: padding.editable,
        ariaLabel: `Padding ${name}`,
        onCommit: (next) =>
          actions.commit(Object.fromEntries(longhands.map((property) => [property, next]))),
      },
      label,
    );
    if (parts.chip) return <div key={name}>{parts.chip}</div>;
    return (
      <CssNumberField
        key={name}
        label={label}
        ariaLabel={`Padding ${name}`}
        value={value}
        mixed={padding.mixed}
        editable={padding.editable}
        disabled={disabled}
        min={0}
        marks={parts.button}
        onPreview={(next) =>
          actions.preview(Object.fromEntries(longhands.map((property) => [property, next])))
        }
        onCommit={(next, scrub) =>
          actions.commit(
            Object.fromEntries(longhands.map((property) => [property, next ?? "0"])),
            scrub ? actions.newGroup("scrub") : undefined,
          )
        }
      />
    );
  };
  const setMode = (next: "block" | "flex" | "grid") => {
    if (next === mode) return;
    if (next === "flex") actions.commit({ display: "flex", "flex-direction": "column" });
    else if (next === "grid")
      actions.commit({ display: "grid", "grid-template-columns": "repeat(2, minmax(0, 1fr))" });
    else actions.commit({ display: "block" });
  };
  return (
    <>
      {display ? (
        <FieldRow label="Layout" marks={props.marks(display)}>
          <ToggleGroup
            aria-label="Layout"
            value={mode === "mixed" ? [] : [mode]}
            disabled={disabled || !display.editable}
            onValueChange={(values) => {
              const next = values.at(-1);
              if (next === "block" || next === "flex" || next === "grid") setMode(next);
            }}
          >
            <Toggle value="block">Block</Toggle>
            <Toggle value="flex">Flex</Toggle>
            <Toggle value="grid">Grid</Toggle>
          </ToggleGroup>
        </FieldRow>
      ) : null}
      {props.select(get("flex-direction"), ["row", "column", "row-reverse", "column-reverse"])}
      {props.select(get("flex-wrap"), ["nowrap", "wrap", "wrap-reverse"])}
      {props.text(get("grid-template-columns"))}
      {props.text(get("grid-template-rows"))}
      {props.select(get("align-items"), ["stretch", "start", "center", "end", "baseline"])}
      {props.select(get("justify-content"), [
        "start",
        "center",
        "end",
        "space-between",
        "space-around",
        "space-evenly",
      ])}
      <div className="grid grid-cols-2 gap-2">
        {props.number(get("gap"), "G", { min: 0 })}
        {rows?.kind === "pair" ? (
          <>
            {side(<SquareDashedIcon />, "vertical", rows.vertical, PADDING_LONGHANDS.vertical)}
            {side("H", "horizontal", rows.horizontal, PADDING_LONGHANDS.horizontal)}
          </>
        ) : rows?.kind === "sides" ? (
          <>
            {side("T", "top", rows.sides.top, PADDING_LONGHANDS.top)}
            {side("R", "right", rows.sides.right, PADDING_LONGHANDS.right)}
            {side("B", "bottom", rows.sides.bottom, PADDING_LONGHANDS.bottom)}
            {side("L", "left", rows.sides.left, PADDING_LONGHANDS.left)}
          </>
        ) : (
          props.number(padding, <SquareDashedIcon />)
        )}
      </div>
      {padding && rows?.kind === "pair" ? (
        <div className="flex justify-end empty:hidden">{props.marks(padding)}</div>
      ) : null}
    </>
  );
}

const SIZING_MODES: ReadonlyArray<{ readonly value: SizingMode; readonly label: string }> = [
  { value: "fixed", label: "Fixed" },
  { value: "hug", label: "Hug" },
  { value: "fill", label: "Fill" },
];

function PositionFields(
  props: Render & {
    readonly get: Get;
    readonly frame: FrameGeometry | null;
  },
) {
  const { get, actions, disabled, frame } = props;
  if (frame) {
    const geometry = (
      label: string,
      key: "x" | "y" | "width" | "height",
      value: number | "auto",
    ) => (
      <CssNumberField
        key={key}
        label={label}
        ariaLabel={`Frame ${key}`}
        value={String(value)}
        mixed={false}
        editable
        disabled={disabled}
        unit=""
        {...(key === "width" || key === "height" ? { min: 1 } : {})}
        onPreview={() => undefined}
        onCommit={(next) => {
          if (next === null) return;
          if (key === "height" && next.trim() === "auto") {
            actions.frameGeometry(frame.frameId, { height: "auto" });
            return;
          }
          const amount = parseLength(next)?.amount;
          if (amount !== undefined) actions.frameGeometry(frame.frameId, { [key]: amount });
        }}
      />
    );
    return (
      <>
        <Pair>
          {geometry("X", "x", frame.x)}
          {geometry("Y", "y", frame.y)}
        </Pair>
        <Pair>
          {geometry("W", "width", frame.width)}
          {geometry("H", "height", frame.height)}
        </Pair>
      </>
    );
  }
  const inset = get("inset");
  const xy = inset ? insetPosition(inset.mixed ? null : inset.value) : null;
  const sizing = (axis: SizingAxis, label: string) => {
    const field = get(axis);
    if (!field) return null;
    return (
      <div key={axis} className="grid grid-cols-[minmax(0,1fr)_88px] gap-2">
        {props.number(field, label, { min: 0 })}
        <CssSelectField
          ariaLabel={`${field.label} sizing`}
          value={field.mode === undefined || field.mode === "mixed" ? null : field.mode}
          mixed={field.mode === "mixed"}
          editable
          disabled={disabled}
          options={SIZING_MODES}
          onCommit={(mode) => actions.sizing(axis, mode as SizingMode)}
        />
      </div>
    );
  };
  const positionAxis = (label: "X" | "Y", property: "left" | "top", value: string) =>
    inset ? (
      <CssNumberField
        key={property}
        label={label}
        ariaLabel={property === "left" ? "X" : "Y"}
        value={value === "auto" ? null : value}
        mixed={inset.mixed}
        editable={inset.editable}
        disabled={disabled}
        onPreview={(next) => actions.preview({ [property]: next })}
        onCommit={(next, scrub) =>
          actions.commit({ [property]: next }, scrub ? actions.newGroup("scrub") : undefined)
        }
      />
    ) : null;
  return (
    <>
      {props.select(get("position"), ["static", "relative", "absolute", "fixed", "sticky"])}
      {xy ? (
        <Pair>
          {positionAxis("X", "left", xy.x)}
          {positionAxis("Y", "top", xy.y)}
        </Pair>
      ) : null}
      {sizing("width", "W")}
      {sizing("height", "H")}
      <Pair>
        {props.number(get("min-width"), "Min W", { min: 0 })}
        {props.number(get("max-width"), "Max W", { min: 0 })}
      </Pair>
      <Pair>
        {props.number(get("min-height"), "Min H", { min: 0 })}
        {props.number(get("max-height"), "Max H", { min: 0 })}
      </Pair>
      <Pair>
        {props.number(get("rotate"), "°", { unit: "deg" })}
        {props.number(get("z-index"), "Z", { unit: "" })}
      </Pair>
    </>
  );
}

function Pair(props: { readonly children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2">{props.children}</div>;
}

/** Opacity drags preview and commit once on release. */
function OpacitySlider(props: {
  readonly field: FieldView;
  readonly disabled: boolean;
  readonly marks: ReactNode;
  readonly actions: InspectorActions;
}) {
  const percent = props.field.mixed ? null : opacityPercent(props.field.value);
  const [draft, setDraft] = useState<number | null>(null);
  if (percent === null && !props.field.mixed) {
    return (
      <CssTextField
        ariaLabel="Opacity"
        prefix="Opacity"
        value={props.field.value}
        mixed={false}
        editable={props.field.editable}
        disabled={props.disabled}
        marks={props.marks}
        onCommit={(value) => props.actions.commit({ opacity: value })}
      />
    );
  }
  return (
    <div className="flex items-end gap-2">
      <Slider
        value={draft ?? percent ?? 100}
        min={0}
        max={100}
        disabled={props.disabled || !props.field.editable}
        format={{ style: "unit", unit: "percent", maximumFractionDigits: 0 }}
        onValueChange={(value) => {
          const next = Array.isArray(value) ? value[0]! : value;
          setDraft(next);
          props.actions.preview({ opacity: opacityValue(next) });
        }}
        onValueCommitted={(value) => {
          const next = Array.isArray(value) ? value[0]! : value;
          setDraft(null);
          props.actions.commit({ opacity: opacityValue(next) });
        }}
      >
        <SliderLabel>
          {props.field.mixed && draft === null ? "Opacity (mixed)" : "Opacity"}
        </SliderLabel>
        <SliderValue />
      </Slider>
      {props.marks}
    </div>
  );
}
