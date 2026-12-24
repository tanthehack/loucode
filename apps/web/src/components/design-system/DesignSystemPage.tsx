import {
  ArchiveIcon,
  ArrowUpIcon,
  BellIcon,
  BotIcon,
  CaseSensitiveIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CopyIcon,
  FileIcon,
  FilePenIcon,
  FolderIcon,
  FrameIcon,
  GitBranchIcon,
  GlobeIcon,
  HammerIcon,
  ListTodoIcon,
  MicIcon,
  PaletteIcon,
  PaperclipIcon,
  PinIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SquareTerminalIcon,
  Trash2Icon,
  TriangleAlertIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";

import { DesignCanvasShowcase } from "../../design/canvas/DesignCanvasShowcase";
import { ProviderMark } from "../../design/icons/ProviderMark";
import { DecisionsSection } from "./DesignSystemDecisions";
import { MoreComponentsSection } from "./DesignSystemMoreComponents";
import { SolarIcon } from "../../design/icons/SolarIcon";
import { getSourceControlPresentationForKind } from "../../sourceControlPresentation";
import { CommandPaletteContent } from "../CommandPaletteContent";
import {
  ACPRegistryIcon,
  AndroidIcon,
  AntigravityIcon,
  AppleIcon,
  ClaudeAI,
  CursorIcon,
  GitIcon,
  JujutsuIcon,
  KiroIcon,
  LinuxIcon,
  OpenAI,
  TraeIcon,
} from "../Icons";
import { CommandPaletteResults } from "../CommandPaletteResults";
import type { CommandPaletteActionItem, CommandPaletteGroup } from "../CommandPalette.logic";
import { ContextChip, ContextChipLabel } from "../ContextChip";
import { ComposerBanner } from "../chat/ComposerBanner";
import { DiffStatLabel } from "../chat/DiffStatLabel";
import { TimelineSystemDivider } from "../chat/TimelineSystemDivider";
import {
  WorkLogBlock,
  WorkLogButton,
  WorkLogDetails,
  WorkLogList,
  WorkLogRow,
} from "../chat/WorkLog";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../ui/alert";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Badge } from "../ui/badge";
import { Button, type ButtonSize, type ButtonVariant, InlineButton } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { CollapsibleSectionHeader, SectionHeaderStatus } from "../ui/collapsible-section-header";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandDialogTrigger,
  CommandFooter,
  CommandInput,
  CommandPanel,
} from "../ui/command";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../ui/empty";
import { Group, GroupSeparator } from "../ui/group";
import { Input } from "../ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupUnit } from "../ui/input-group";
import { Kbd, KbdGroup } from "../ui/kbd";
import { Label } from "../ui/label";
import { LabeledSection } from "../ui/labeled-section";
import {
  MENU_ITEM_ROW_CLASS,
  MENU_LIST_CLASS,
  MENU_POPUP_SURFACE_CLASS,
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from "../ui/menu";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "../ui/number-field";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { Radio, RadioGroup } from "../ui/radio-group";
import { ScrollArea } from "../ui/scroll-area";
import {
  Select,
  SelectButton,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Separator } from "../ui/separator";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { StatusDot } from "../ui/status-dot";
import { Switch } from "../ui/switch";
import { Tabs, TabsCount, TabsList, TabsTab } from "../ui/tabs";
import { Text } from "../ui/text";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/**
 * Every exported variant, by layer. The page renders these lists, so a variant
 * that exists in code but not here shows up as a gap the next reader can see.
 */
const BUTTON_VARIANTS: ReadonlyArray<ButtonVariant> = [
  "default",
  "secondary",
  "agent",
  "destructive",
  "destructive-outline",
  "warning-outline",
  "destructive-tint",
  "merged-tint",
  "info-tint",
  "ghost",
  "ghost-muted",
  "ghost-destructive",
  "floating",
  "link",
];
const BUTTON_OVERLAY_VARIANTS: ReadonlyArray<ButtonVariant> = [
  "overlay",
  "media-close",
  "media-navigation",
];
const BUTTON_TEXT_SIZES: ReadonlyArray<ButtonSize> = [
  "micro",
  "xs",
  "compact",
  "comfortable",
  "standard",
  "sm",
  "sm-multiline",
  "default",
];
const BUTTON_ICON_SIZES: ReadonlyArray<ButtonSize> = [
  "icon-micro",
  "icon-xs",
  "icon-sm",
  "icon",
  "icon-comfortable",
];
const BADGE_VARIANTS = [
  "secondary",
  "outline",
  "success",
  "merged",
  "warning",
  "error",
  "info",
  "agent",
  "unavailable",
  "quiet",
] as const;
const BADGE_SIZES = ["sm", "default", "lg", "count"] as const;
const ALERT_VARIANTS = ["default", "info", "warning", "error"] as const;

/**
 * A dev-only catalog of the design system, one section per layer of
 * primitives. The sidebar (DesignSystemSidebarNav) links to each section.
 */
export function DesignSystemPage() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-6 pt-6 pb-24">
        <Text variant="body" tone="muted" render={<p />}>
          Every primitive, composed primitive and shared component, live. Screens are built from
          these; a new need becomes a variant here, not a one-off style. Only dev builds serve this
          page.
        </Text>
        <DecisionsSection />
        <CoreComponentsSection />
        <MoreComponentsSection />
        <FoundationsSection />
        <ButtonsSection />
        <ControlsSection />
        <InputsSection />
        <BadgesSection />
        <StatusSection />
        <GroupsSection />
        <OverlaysSection />
        <PaletteSection />
        <FeedbackSection />
        <WorkLogSection />
        <ComposerSection />
        <DesignCanvasShowcase />
      </div>
    </ScrollArea>
  );
}

function Section({
  id,
  title,
  layer,
  description,
  children,
}: {
  id: string;
  title: string;
  layer: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-strong-foreground">{title}</h2>
          <Badge variant="secondary">{layer}</Badge>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-col gap-8">{children}</div>
    </section>
  );
}

/** One labelled specimen. `source` names the import an agent should reach for. */
function Specimen({
  label,
  source,
  children,
  stack = false,
}: {
  label: string;
  source?: string;
  children: ReactNode;
  stack?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {source ? <code className="font-mono text-2xs text-dim-foreground">{source}</code> : null}
      </div>
      <div
        className={stack ? "flex flex-col items-start gap-3" : "flex flex-wrap items-center gap-3"}
      >
        {children}
      </div>
    </div>
  );
}

/** A caption under a specimen in a matrix. */
function Caption({ children }: { children: ReactNode }) {
  return <span className="font-mono text-2xs text-dim-foreground">{children}</span>;
}

function Cell({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      {children}
      <Caption>{caption}</Caption>
    </div>
  );
}

/** A framed stage for components that need their own surface, such as the composer tray. */
function Stage({ children, width = "md" }: { children: ReactNode; width?: "md" | "lg" }) {
  return (
    <div
      className={
        width === "lg"
          ? "w-full max-w-2xl rounded-card border border-divider p-4"
          : "w-full max-w-md rounded-card border border-divider p-4"
      }
    >
      {children}
    </div>
  );
}

/* Core components (Paper "Core components") */

const FILL_STEPS = [
  ["ground", "bg-sidebar", "Window, sidebar"],
  ["canvas", "bg-background", "Thread pane"],
  ["surface", "bg-card", "Cards, dialogs"],
  ["field", "bg-field", "Inputs, tracks, composer"],
  ["raised", "bg-popover", "Menus, secondary buttons"],
  ["thumb", "bg-thumb", "Tooltips, selected segment"],
] as const;

const CORE_STATES = ["Default", "Hover", "Focused", "Disabled"] as const;

/** A state's preview props: hover is data-pressed, focus is data-focus-preview. */
function statePreview(state: (typeof CORE_STATES)[number]) {
  return {
    "data-pressed": state === "Hover" ? "" : undefined,
    "data-focus-preview": state === "Focused" ? "" : undefined,
    disabled: state === "Disabled",
  };
}

const CORE_BUTTON_ROWS = [
  ["Primary", "default"],
  ["Secondary", "secondary"],
  ["Ghost", "ghost"],
  ["Agent", "agent"],
  ["Danger", "destructive"],
] as const satisfies ReadonlyArray<readonly [string, ButtonVariant]>;

/** A grid with a caption column and one column per state. */
function StateGrid({ columns, children }: { columns: ReadonlyArray<string>; children: ReactNode }) {
  return (
    <div
      className="grid items-center gap-x-6 gap-y-3"
      style={{ gridTemplateColumns: `6rem repeat(${columns.length}, auto)` }}
    >
      <span />
      {columns.map((column) => (
        <Caption key={column}>{column}</Caption>
      ))}
      {children}
    </div>
  );
}

/** The real menu row classes on a static raised surface, so every row state shows at once. */
function StaticMenu({ children }: { children: ReactNode }) {
  return (
    <div className={`${MENU_POPUP_SURFACE_CLASS} w-58`}>
      <div className={MENU_LIST_CLASS}>{children}</div>
    </div>
  );
}

function StaticMenuRow({
  children,
  state,
}: {
  children: ReactNode;
  state?: "highlighted" | "selected" | "disabled" | "destructive";
}) {
  return (
    <div
      className={MENU_ITEM_ROW_CLASS}
      data-disabled={state === "disabled" ? "" : undefined}
      data-highlighted={state === "highlighted" ? "" : undefined}
      data-selected={state === "selected" ? "" : undefined}
      data-variant={state === "destructive" ? "destructive" : "default"}
    >
      {children}
    </div>
  );
}

function CoreComponentsSection() {
  const [plan, setPlan] = useState("plan");
  const [sizing, setSizing] = useState("fill");
  const [discardOpen, setDiscardOpen] = useState(false);
  return (
    <Section
      id="core"
      title="Core components"
      layer="Paper"
      description="Borderless layers stepped by fill. One signal per element: selected is a fill step, focus is a ring, hover is a 5% lift. Colour lives on small marks only. Hover previews use data-pressed and focus previews data-focus-preview; fields and selection controls show hover under the pointer."
    >
      <Specimen label="Fill steps" source="bg-sidebar … bg-thumb">
        <div className="grid w-full grid-cols-3 gap-2 sm:grid-cols-6">
          {FILL_STEPS.map(([name, className, use]) => (
            <div
              key={name}
              className={`flex h-16 flex-col justify-end rounded-control p-2.5 ${className}`}
            >
              <span className="text-meta font-medium text-strong-foreground">{name}</span>
              <span className="text-caption text-dim-foreground">{use}</span>
            </div>
          ))}
        </div>
      </Specimen>

      <Specimen label="Buttons" source={'<Button variant size="comfortable">'}>
        <Button size="comfortable">Open pull request</Button>
        <Button size="comfortable" variant="secondary">
          Capture screen
        </Button>
        <Button size="comfortable" variant="agent">
          <ProviderMark name="claude" />
          Ask Claude
        </Button>
        <Button size="comfortable" variant="ghost">
          Cancel
        </Button>
        <Button size="comfortable" variant="destructive">
          Discard changes
        </Button>
        <Button size="compact">
          <PlusIcon />
          Add flex
        </Button>
        <Button size="compact" variant="secondary">
          <PlusIcon />
          Add grid
        </Button>
        <Button size="compact" variant="ghost">
          <PlayIcon />
          Play
        </Button>
      </Specimen>
      <Specimen label="Button states" source={'<Button size="compact">'}>
        <StateGrid columns={CORE_STATES}>
          {CORE_BUTTON_ROWS.map(([label, variant]) => (
            <Fragment key={variant}>
              <Caption>{label}</Caption>
              {CORE_STATES.map((state) => (
                <span key={state}>
                  <Button size="compact" variant={variant} {...statePreview(state)}>
                    {variant === "agent" ? <ProviderMark name="agent-default" /> : null}
                    Export
                  </Button>
                </span>
              ))}
            </Fragment>
          ))}
          <Caption>Icon button</Caption>
          {CORE_STATES.map((state) => (
            <span key={state} className="flex gap-2">
              <Button size="icon-sm" variant="ghost" aria-label="Frame" {...statePreview(state)}>
                <FrameIcon />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Pinned"
                aria-pressed
                {...statePreview(state)}
              >
                <SolarIcon name="pin" variant="bold" />
              </Button>
            </span>
          ))}
        </StateGrid>
      </Specimen>
      <Specimen label="Button sizes" source="compact 28, comfortable 34, icon-sm, icon-comfortable">
        <Cell caption="compact">
          <Button size="compact" variant="secondary">
            Compact
          </Button>
        </Cell>
        <Cell caption="comfortable">
          <Button size="comfortable" variant="secondary">
            Comfortable
          </Button>
        </Cell>
        <Cell caption="icon-sm">
          <Button size="icon-sm" variant="ghost" aria-label="Add">
            <PlusIcon />
          </Button>
        </Cell>
        <Cell caption="icon-comfortable">
          <Button size="icon-comfortable" variant="ghost" aria-label="Add">
            <PlusIcon />
          </Button>
        </Cell>
      </Specimen>

      <Specimen label="Text tabs" source={'<Tabs> <TabsList variant="text" size>'} stack>
        {(["compact", "comfortable"] as const).map((size) => (
          <Tabs key={size} defaultValue="layers" className="w-80">
            <TabsList variant="text" size={size}>
              <TabsTab value="layers">Layers</TabsTab>
              <TabsTab value="thread">
                Thread <TabsCount>3</TabsCount>
              </TabsTab>
              <TabsTab value="assets">Assets</TabsTab>
              <TabsTab value="css" disabled>
                CSS
              </TabsTab>
            </TabsList>
          </Tabs>
        ))}
        <Tabs defaultValue="design" className="w-80">
          <TabsList variant="text">
            <TabsTab value="design">Design</TabsTab>
            <TabsTab value="prototype" data-focus-preview>
              Prototype (focus)
            </TabsTab>
          </TabsList>
        </Tabs>
      </Specimen>
      <Specimen
        label="Segmented tabs"
        source={'<Tabs> <TabsList variant="segmented"> or <ToggleGroup>'}
      >
        <Cell caption="Tabs, dock and inspector">
          <Tabs value={plan} onValueChange={(next) => setPlan(String(next))}>
            <TabsList>
              <TabsTab value="ask">Ask</TabsTab>
              <TabsTab value="plan">Plan</TabsTab>
              <TabsTab value="act">Act</TabsTab>
            </TabsList>
          </Tabs>
        </Cell>
        <Cell caption="ToggleGroup, a mode switch">
          <ToggleGroup value={[sizing]} onValueChange={(next) => next[0] && setSizing(next[0])}>
            <Toggle value="fill">Fill</Toggle>
            <Toggle value="hug">Hug</Toggle>
            <Toggle value="fixed">Fixed</Toggle>
          </ToggleGroup>
        </Cell>
        <Cell caption="focused, disabled">
          <Tabs defaultValue="design">
            <TabsList>
              <TabsTab value="design">Design</TabsTab>
              <TabsTab value="prototype" data-focus-preview>
                Prototype
              </TabsTab>
              <TabsTab value="css" disabled>
                CSS
              </TabsTab>
            </TabsList>
          </Tabs>
        </Cell>
      </Specimen>

      <Specimen label="Selection controls" source="<Switch> <Checkbox> <Radio>">
        <StateGrid columns={["Off", "On", "Focused", "Disabled"]}>
          <Caption>Switch</Caption>
          <Switch />
          <Switch defaultChecked />
          <Switch defaultChecked data-focus-preview />
          <Switch disabled defaultChecked />
          <Caption>Switch sm</Caption>
          <Switch size="sm" />
          <Switch size="sm" defaultChecked />
          <Switch size="sm" defaultChecked data-focus-preview />
          <Switch size="sm" disabled />
          <Caption>Checkbox</Caption>
          <Checkbox />
          <Checkbox defaultChecked />
          <Checkbox defaultChecked data-focus-preview />
          <Checkbox disabled defaultChecked />
          <Caption>Mixed</Caption>
          <Checkbox indeterminate />
          <span />
          <span />
          <span />
          <Caption>Radio</Caption>
          <RadioGroup defaultValue="" className="contents">
            <Radio value="off" />
          </RadioGroup>
          <RadioGroup defaultValue="on" className="contents">
            <Radio value="on" />
          </RadioGroup>
          <RadioGroup defaultValue="on" className="contents">
            <Radio value="on" data-focus-preview />
          </RadioGroup>
          <RadioGroup defaultValue="on" className="contents" disabled>
            <Radio value="on" />
          </RadioGroup>
        </StateGrid>
      </Specimen>

      <Specimen
        label="Inputs"
        source="<Input size='compact'> <SelectTrigger size='compact'> <InputGroup>"
      >
        <StateGrid columns={["Default", "Focused", "Disabled"]}>
          <Caption>Text input</Caption>
          <Input size="compact" placeholder="Layer name" className="w-44" />
          <Input size="compact" defaultValue="Hero" data-focus-preview className="w-44" />
          <Input size="compact" placeholder="Layer name" disabled className="w-44" />
          <Caption>Select</Caption>
          {(["Default", "Focused", "Disabled"] as const).map((state) => (
            <Select
              key={state}
              defaultValue="inter"
              items={FONT_ITEMS}
              disabled={state === "Disabled"}
            >
              <SelectTrigger
                size="compact"
                className="w-44 min-w-0"
                data-focus-preview={state === "Focused" ? "" : undefined}
                leadingIcon={<CaseSensitiveIcon />}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {FONT_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          ))}
          <Caption>Search</Caption>
          {(["Default", "Focused", "Disabled"] as const).map((state) => (
            <InputGroup key={state} className="w-44">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search"
                disabled={state === "Disabled"}
                data-focus-preview={state === "Focused" ? "" : undefined}
                defaultValue={state === "Focused" ? "hero" : undefined}
              />
              <InputGroupAddon align="inline-end">
                <Kbd>⌘F</Kbd>
              </InputGroupAddon>
            </InputGroup>
          ))}
        </StateGrid>
      </Specimen>
      <Specimen
        label="Field with label and hint"
        source="<Label> <Input> <Text variant='caption'>"
        stack
      >
        <div className="flex w-72 flex-col gap-1.5">
          <Text variant="meta" tone="default" render={<label htmlFor="core-component-name" />}>
            Component name
          </Text>
          <Input id="core-component-name" size="compact" defaultValue="pricing card" aria-invalid />
          <span className="flex items-center gap-1.25">
            <CircleAlertIcon className="size-3 text-danger" />
            <Text variant="caption" tone="default">
              Use PascalCase, like PricingCard
            </Text>
          </span>
        </div>
        <div className="flex w-72 flex-col gap-1.5">
          <Text variant="meta" tone="default">
            Description
          </Text>
          <Textarea defaultValue="Plan name, price and the three features that matter." />
        </div>
      </Specimen>

      <Specimen label="Menu rows" source="MENU_ITEM_ROW_CLASS on MENU_POPUP_SURFACE_CLASS">
        <StaticMenu>
          <StaticMenuRow state="highlighted">
            <FrameIcon />
            Wrap in frame
            <MenuShortcut>⌥⌘G</MenuShortcut>
          </StaticMenuRow>
          <StaticMenuRow>
            <CopyIcon />
            Duplicate
            <MenuShortcut>⌘D</MenuShortcut>
          </StaticMenuRow>
          <StaticMenuRow>
            <FolderIcon />
            Move to page
            <ChevronRightIcon className="ms-auto size-3 text-muted-foreground" />
          </StaticMenuRow>
          <MenuSeparator />
          <StaticMenuRow>
            <ProviderMark name="agent-default" className="text-agent" />
            Ask agent about this…
            <MenuShortcut>⌘L</MenuShortcut>
          </StaticMenuRow>
          <MenuSeparator />
          <StaticMenuRow state="destructive">
            <Trash2Icon />
            Delete
            <MenuShortcut>⌫</MenuShortcut>
          </StaticMenuRow>
        </StaticMenu>
        <StaticMenu>
          <StaticMenuRow>Default</StaticMenuRow>
          <StaticMenuRow state="highlighted">Highlighted</StaticMenuRow>
          <StaticMenuRow state="selected">
            <CheckIcon />
            Selected
          </StaticMenuRow>
          <StaticMenuRow state="disabled">Disabled</StaticMenuRow>
          <StaticMenuRow state="destructive">Delete page</StaticMenuRow>
        </StaticMenu>
      </Specimen>
      <Specimen label="Overlays, live" source="<Menu> <Select> <Tooltip> <Popover> <AlertDialog>">
        <Menu>
          <MenuTrigger render={<Button size="compact" variant="secondary" />}>
            Open menu
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuGroup>
              <MenuGroupLabel>Arrange</MenuGroupLabel>
              <MenuItem>
                <FrameIcon />
                Wrap in frame
                <MenuShortcut>⌥⌘G</MenuShortcut>
              </MenuItem>
              <MenuItem>
                <CopyIcon />
                Duplicate
                <MenuShortcut>⌘D</MenuShortcut>
              </MenuItem>
            </MenuGroup>
            <MenuSeparator />
            <MenuItem variant="destructive">
              <Trash2Icon />
              Delete
              <MenuShortcut>⌫</MenuShortcut>
            </MenuItem>
          </MenuPopup>
        </Menu>
        <Select defaultValue="medium" items={WEIGHT_ITEMS}>
          <SelectTrigger size="compact" className="w-44 min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {WEIGHT_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <Tooltip>
          <TooltipTrigger render={<Button size="icon-sm" variant="ghost" aria-label="Frame" />}>
            <FrameIcon />
          </TooltipTrigger>
          <TooltipPopup>
            Frame <Kbd>F</Kbd>
          </TooltipPopup>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger render={<Button size="compact" variant="ghost" />}>
            Tooltip below
          </TooltipTrigger>
          <TooltipPopup side="bottom">Hide layer</TooltipPopup>
        </Tooltip>
        <Popover>
          <PopoverTrigger render={<Button size="compact" variant="secondary" />}>
            Export
          </PopoverTrigger>
          <PopoverPopup>
            <div className="flex w-60 flex-col gap-2.5">
              <PopoverTitle>Export Hero</PopoverTitle>
              <p className="text-meta text-foreground">
                PNG at 2×, 2560 × 1280. Background stays transparent.
              </p>
              <div className="flex justify-end">
                <Button size="compact">Export</Button>
              </div>
            </div>
          </PopoverPopup>
        </Popover>
        <Button size="compact" variant="secondary" onClick={() => setDiscardOpen(true)}>
          Dialog
        </Button>
        <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
          <AlertDialogPopup className="max-w-105">
            <AlertDialogHeader>
              <AlertDialogTitle>Discard Claude’s changes?</AlertDialogTitle>
              <AlertDialogDescription>
                Claude rewrote 3 layers in Hero since your last checkpoint. Discarding restores the
                checkpoint from 4 minutes ago.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button size="comfortable" variant="ghost" />}>
                Keep changes
              </AlertDialogClose>
              <AlertDialogClose render={<Button size="comfortable" />}>Discard</AlertDialogClose>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      </Specimen>
      <Specimen label="Keys" source="<Kbd variant>">
        <Cell caption="key">
          <span className="flex gap-1">
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
            <Kbd>⌥⌘G</Kbd>
            <Kbd>Esc</Kbd>
          </span>
        </Cell>
        <Cell caption="bare, for menus">
          <Kbd variant="bare">⌥⌘G</Kbd>
        </Cell>
        <Cell caption="hint">
          <Kbd variant="hint">⌘↵</Kbd>
        </Cell>
        <Cell caption="hint on primary">
          <Button size="comfortable">
            Send <Kbd variant="hint">⌘↵</Kbd>
          </Button>
        </Cell>
      </Specimen>

      <Specimen label="Badges" source="<Badge variant size>">
        <Cell caption="count">
          <span className="flex gap-1.5">
            <Badge size="count">3</Badge>
            <Badge size="count" variant="agent">
              <ProviderMark name="agent-default" />2
            </Badge>
            <Badge size="count" variant="warning">
              <SolarIcon name="danger-triangle" variant="bold" />1
            </Badge>
            <Badge size="count" variant="success">
              <SolarIcon name="check-circle" variant="bold" />
              12
            </Badge>
          </span>
        </Cell>
        <Cell caption="label">
          <span className="flex gap-1.5">
            <Badge>Draft</Badge>
            <Badge variant="agent">
              <ProviderMark name="claude" />
              Claude editing
            </Badge>
            <Badge variant="warning">
              <SolarIcon name="danger-triangle" variant="bold" />
              Needs review
            </Badge>
            <Badge variant="error">
              <SolarIcon name="close-circle" variant="bold" />
              Build failed
            </Badge>
            <Badge variant="success">
              <SolarIcon name="check-circle" variant="bold" />
              Merged
            </Badge>
            <Badge>
              <GitBranchIcon />
              feature/landing
            </Badge>
          </span>
        </Cell>
        <Cell caption="toned, no icon: a dot">
          <span className="flex gap-1.5">
            <Badge variant="success">Open</Badge>
            <Badge variant="warning">Conflicts</Badge>
            <Badge variant="error">Closed</Badge>
          </span>
        </Cell>
      </Specimen>
      <Specimen label="Toasts" source="toastManager.add({ type })">
        {(
          [
            ["success", "Copied as JSX", undefined],
            ["info", "Synced with the main branch", undefined],
            ["warning", "Codex is waiting on you", "Shorten the headline or keep it on two lines?"],
            [
              "error",
              "Push failed",
              "origin rejected feature/landing-refresh. Pull first, then retry.",
            ],
          ] as const
        ).map(([type, title, description]) => (
          <Button
            key={type}
            size="compact"
            variant="secondary"
            onClick={() => toastManager.add({ type, title, description })}
          >
            {type}
          </Button>
        ))}
      </Specimen>
    </Section>
  );
}

const FONT_ITEMS = [
  { value: "inter", label: "Inter" },
  { value: "sf", label: "SF Pro" },
  { value: "menlo", label: "Menlo" },
];
const WEIGHT_ITEMS = [
  { value: "regular", label: "Regular" },
  { value: "medium", label: "Medium" },
  { value: "semibold", label: "Semibold" },
  { value: "bold", label: "Bold" },
];

/* Foundations */

const COLOR_TOKENS = [
  ["background", "bg-background"],
  ["card", "bg-card"],
  ["popover", "bg-popover"],
  ["muted", "bg-muted"],
  ["primary", "bg-primary"],
  ["strong-foreground", "bg-strong-foreground"],
  ["foreground", "bg-foreground"],
  ["muted-foreground", "bg-muted-foreground"],
  ["dim-foreground", "bg-dim-foreground"],
  ["placeholder", "bg-placeholder"],
  ["hairline", "bg-hairline"],
  ["divider", "bg-divider"],
  ["success", "bg-success"],
  ["warning", "bg-warning"],
  ["error", "bg-error"],
  ["info", "bg-info"],
  ["merged", "bg-merged"],
  ["ring", "bg-ring"],
] as const;

const TEXT_TIERS = [
  ["strong-foreground", "text-strong-foreground", "Titles and the current item"],
  ["foreground", "text-foreground", "Body text"],
  ["secondary-label", "text-secondary-label", "Secondary labels"],
  ["muted-foreground", "text-muted-foreground", "Descriptions, idle icons"],
  ["dim-foreground", "text-dim-foreground", "Meta, captions, section labels"],
  ["placeholder", "text-placeholder", "Placeholders"],
] as const;

const TYPE_ROLES = [
  ["title", "20 / 590 −0.01em", "Page and section titles"],
  ["prompt", "14 / 400", "The prompt, search fields, chat bubbles"],
  ["label", "14 / 510", "Row titles and button labels"],
  ["body", "14 / 400", "Descriptions and running copy"],
  ["meta", "12 / 400", "Menu rows, chips, metadata, small section headings"],
  ["caption", "11 / 400", "Key hints, status, captions"],
  ["micro", "11 / 510", "Badges, status pills and counters in tight chrome"],
] as const;

const RADII = [
  ["kbd", "rounded-kbd"],
  ["badge", "rounded-badge"],
  ["row", "rounded-row"],
  ["item", "rounded-item"],
  ["control", "rounded-control"],
  ["card", "rounded-card"],
  ["pane", "rounded-pane"],
] as const;

const SURFACES = [
  ["surface-raised", "surface-raised", "Secondary buttons, select triggers"],
  ["surface-lit", "surface-lit", "Primary buttons"],
  ["surface-well", "surface-well", "Inputs, unchecked controls"],
  ["surface-card", "surface-card", "In-flow cards"],
  ["surface-card-settings", "surface-card-settings", "Settings groups"],
  ["surface-panel", "surface-panel", "Approval and question panels"],
  ["surface-popover", "surface-popover", "Menus and popovers"],
  ["surface-tooltip", "surface-tooltip", "Tooltips"],
  ["surface-tray", "surface-tray", "The composer tray"],
  ["surface-selected", "surface-selected", "The current item"],
  ["surface-ghost-hover", "surface-ghost-hover", "Hover on chrome-less controls"],
] as const;

const PROVIDER_LOGOS = [
  ["openai", OpenAI],
  ["claude", ClaudeAI],
  ["github", getSourceControlPresentationForKind("github").Icon],
  ["cursor", CursorIcon],
  ["trae", TraeIcon],
  ["apple", AppleIcon],
  ["android", AndroidIcon],
  ["gitlab", getSourceControlPresentationForKind("gitlab").Icon],
  ["azure-devops", getSourceControlPresentationForKind("azure-devops").Icon],
  ["bitbucket", getSourceControlPresentationForKind("bitbucket").Icon],
  ["forgejo", getSourceControlPresentationForKind("forgejo").Icon],
  ["jujutsu", JujutsuIcon],
  ["git", GitIcon],
  ["kiro", KiroIcon],
  ["antigravity", AntigravityIcon],
  ["linux", LinuxIcon],
  ["acp-registry", ACPRegistryIcon],
] as const;

function FoundationsSection() {
  return (
    <Section
      id="foundations"
      title="Foundations"
      layer="tokens"
      description="Theme tokens and surface recipes. Components read these; feature code should rarely name one directly. Custom themes and the surface-style setting repaint everything here."
    >
      <Specimen label="Color roles" source="bg-* / text-* tokens">
        <div className="grid w-full grid-cols-3 gap-3 sm:grid-cols-6">
          {COLOR_TOKENS.map(([name, className]) => (
            <div key={name} className="flex flex-col gap-1.5">
              <div className={`h-10 rounded-control border border-divider ${className}`} />
              <Caption>{name}</Caption>
            </div>
          ))}
        </div>
      </Specimen>
      <Specimen label="Text tiers" stack>
        {TEXT_TIERS.map(([name, className, use]) => (
          <div key={name} className="flex items-baseline gap-3">
            <span className={`w-40 text-sm font-medium ${className}`}>{name}</span>
            <span className="text-xs text-dim-foreground">{use}</span>
          </div>
        ))}
      </Specimen>
      <Specimen label="Type roles" source="<Text variant tone>" stack>
        {TYPE_ROLES.map(([variant, spec, use]) => (
          <div key={variant} className="flex items-baseline gap-4">
            <span className="w-32 shrink-0">
              <Text variant="caption" tone="dim" mono>
                {variant} {spec}
              </Text>
            </span>
            <Text variant={variant}>{use}</Text>
          </div>
        ))}
      </Specimen>
      <Specimen label="Radii by role" source="rounded-{role}">
        {RADII.map(([name, className]) => (
          <Cell key={name} caption={name}>
            <div className={`size-12 border border-divider surface-raised ${className}`} />
          </Cell>
        ))}
      </Specimen>
      <Specimen label="Surface recipes" source="surface-*">
        <div className="grid w-full grid-cols-2 gap-4 sm:grid-cols-4">
          {SURFACES.map(([name, className, use]) => (
            <div key={name} className="flex flex-col gap-1.5">
              <div className={`h-14 rounded-control ${className}`} />
              <Caption>{name}</Caption>
              <span className="text-2xs text-dim-foreground">{use}</span>
            </div>
          ))}
        </div>
      </Specimen>
      <Specimen label="Provider logos" source="~/components/Icons">
        {PROVIDER_LOGOS.map(([name, Logo]) => (
          <Cell key={name} caption={name}>
            <Logo aria-hidden className="size-6 text-foreground" />
          </Cell>
        ))}
      </Specimen>
    </Section>
  );
}

/* Buttons */

const BUTTON_STATES = ["rest", "hover / pressed", "focus", "disabled", "loading"] as const;
const MATRIX_VARIANTS = [
  ["default", "Approve"],
  ["secondary", "Button"],
  ["destructive", "Delete"],
  ["destructive-outline", "Decline"],
  ["ghost", "Ghost"],
] as const satisfies ReadonlyArray<readonly [ButtonVariant, string]>;

/** One variant across every interaction state, using the real Button. */
function ButtonStateRow({ variant, label }: { variant: ButtonVariant; label: string }) {
  return (
    <>
      <Caption>{variant}</Caption>
      <Button variant={variant} size="standard">
        {label}
      </Button>
      <Button variant={variant} size="standard" data-pressed>
        {label}
      </Button>
      <Button variant={variant} size="standard" data-focus-preview>
        {label}
      </Button>
      <Button variant={variant} size="standard" disabled>
        {label}
      </Button>
      <Button variant={variant} size="standard" disabled>
        <Spinner />
        {label}
      </Button>
    </>
  );
}

function ButtonsSection() {
  return (
    <Section
      id="buttons"
      title="Buttons"
      layer="primitive"
      description="One Button with a variant and a size. Use render={<a/>} or render={<MenuTrigger/>} to put the look on another element. InlineButton is the text action inside a sentence."
    >
      <Specimen label="Variants" source={'<Button variant size="standard">'}>
        {BUTTON_VARIANTS.map((variant) => (
          <Cell key={variant} caption={variant}>
            <Button variant={variant} size="standard">
              Button
            </Button>
          </Cell>
        ))}
      </Specimen>
      <Specimen label="Media overlays" source="<Button variant>">
        <div className="relative flex h-24 w-full max-w-md items-center justify-center gap-4 overflow-hidden rounded-card bg-linear-to-br from-info/40 to-merged/40">
          {BUTTON_OVERLAY_VARIANTS.map((variant) => (
            <Cell key={variant} caption={variant}>
              <Button
                variant={variant}
                size="icon-sm"
                aria-label={variant}
                className="static translate-y-0"
              >
                <XIcon />
              </Button>
            </Cell>
          ))}
        </div>
      </Specimen>
      <Specimen label="Text sizes" source="<Button size>">
        {BUTTON_TEXT_SIZES.map((size) => (
          <Cell key={size} caption={size}>
            <Button variant="secondary" size={size}>
              <PlusIcon />
              New thread
            </Button>
          </Cell>
        ))}
      </Specimen>
      <Specimen label="Icon sizes" source="<Button size='icon-*'>">
        {BUTTON_ICON_SIZES.map((size) => (
          <Cell key={size} caption={size}>
            <Button variant="secondary" size={size} aria-label={size}>
              <SettingsIcon />
            </Button>
          </Cell>
        ))}
      </Specimen>
      <Specimen label="States" source="disabled, key hint, spinner">
        <Button>
          Approve <Kbd>⏎</Kbd>
        </Button>
        <Button variant="secondary">
          Decline <Kbd>Esc</Kbd>
        </Button>
        <Button variant="destructive">
          <Trash2Icon />
          Delete <Kbd>⌘⌫</Kbd>
        </Button>
        <Button disabled>Disabled</Button>
        <Button variant="secondary" disabled>
          <Spinner />
          Saving
        </Button>
      </Specimen>
      <Specimen label="State matrix" source="hover = data-pressed, focus = data-focus-preview">
        <div className="grid grid-cols-[auto_repeat(5,auto)] items-center gap-x-4 gap-y-3">
          <span />
          {BUTTON_STATES.map((state) => (
            <Caption key={state}>{state}</Caption>
          ))}
          {MATRIX_VARIANTS.map(([variant, label]) => (
            <ButtonStateRow key={variant} variant={variant} label={label} />
          ))}
        </div>
      </Specimen>
      <Specimen label="Inline" source="<InlineButton tone>">
        <div className="grid grid-cols-3 gap-6">
          <div className="flex flex-col items-start gap-2">
            <Caption>Default</Caption>
            <InlineButton>Undo</InlineButton>
          </div>
          <div className="flex flex-col items-start gap-2">
            <Caption>Muted</Caption>
            <InlineButton tone="muted">Details</InlineButton>
          </div>
          <div className="flex flex-col items-start gap-2">
            <Caption>Destructive</Caption>
            <InlineButton tone="destructive">Remove</InlineButton>
          </div>
        </div>
      </Specimen>
    </Section>
  );
}

/* Controls */

function ControlsSection() {
  const [checked, setChecked] = useState(true);
  const [mode, setMode] = useState("build");
  return (
    <Section
      id="controls"
      title="Controls"
      layer="primitive"
      description="Switch, checkbox, radio and the segmented control. Pair each with a Label; the label is part of the hit target."
    >
      <Specimen label="Switch" source="<Switch size mixed>">
        <Label>
          <Switch checked={checked} onCheckedChange={setChecked} />
          Collapse on scroll
        </Label>
        <Label>
          <Switch size="sm" defaultChecked />
          Small
        </Label>
        <Label>
          <Switch mixed />
          Mixed
        </Label>
        <Label>
          <Switch defaultChecked data-focus-preview />
          Focus
        </Label>
        <Label>
          <Switch disabled />
          Disabled
        </Label>
        <Label>
          <Switch disabled defaultChecked />
          Disabled on
        </Label>
      </Specimen>
      <Specimen label="Checkbox" source="<Checkbox>">
        <Label>
          <Checkbox defaultChecked />
          Checked
        </Label>
        <Label>
          <Checkbox />
          Unchecked
        </Label>
        <Label>
          <Checkbox indeterminate />
          Mixed
        </Label>
        <Label>
          <Checkbox aria-invalid />
          Invalid
        </Label>
        <Label>
          <Checkbox data-focus-preview />
          Focus
        </Label>
        <Label>
          <Checkbox disabled defaultChecked />
          Disabled
        </Label>
      </Specimen>
      <Specimen label="Radio" source="<RadioGroup> <Radio>">
        <RadioGroup defaultValue="remote">
          <Label>
            <Radio value="remote" />
            Remote threads only
          </Label>
          <Label>
            <Radio value="every" />
            Every thread
          </Label>
          <Label>
            <Radio value="none" disabled />
            Disabled
          </Label>
        </RadioGroup>
      </Specimen>
      <Specimen label="Segmented" source="<ToggleGroup variant>">
        <Cell caption="segmented (default)">
          <ToggleGroup value={[mode]} onValueChange={(next) => next[0] && setMode(next[0])}>
            <Toggle value="build">
              <HammerIcon />
              Build
            </Toggle>
            <Toggle value="plan">
              <ListTodoIcon />
              Plan
            </Toggle>
          </ToggleGroup>
        </Cell>
        <Cell caption="default (icon toggles)">
          <ToggleGroup variant="default" defaultValue={["pin"]}>
            <Toggle value="pin" aria-label="Pin">
              <PinIcon />
            </Toggle>
            <Toggle value="archive" aria-label="Archive">
              <ArchiveIcon />
            </Toggle>
          </ToggleGroup>
        </Cell>
        <Cell caption="outline detached">
          <ToggleGroup variant="outline" detached defaultValue={["a"]}>
            <Toggle value="a">Public</Toggle>
            <Toggle value="b">Private</Toggle>
          </ToggleGroup>
        </Cell>
      </Specimen>
    </Section>
  );
}

/* Inputs */

const BRANCH_ITEMS = [
  { value: "main", label: "main" },
  { value: "maria/composer-tray", label: "maria/composer-tray" },
  { value: "julius/redesign", label: "julius/redesign" },
];
const EFFORT_ITEMS = [
  { value: "low", label: "Low" },
  { value: "high", label: "High" },
];

function InputsSection() {
  return (
    <Section
      id="inputs"
      title="Inputs"
      layer="primitive + composed"
      description="Input, Textarea and NumberField are primitives. InputGroup composes an input with addons (icons, key hints, buttons, units) and owns their spacing."
    >
      <Specimen label="Input sizes" source="<Input size>">
        {(["compact", "sm", "default", "lg"] as const).map((size) => (
          <Cell key={size} caption={size}>
            <Input size={size} placeholder="owner/repo" className="w-44" />
          </Cell>
        ))}
      </Specimen>
      <Specimen label="Input states">
        <Cell caption="empty">
          <Input placeholder="owner/repo" className="w-44" />
        </Cell>
        <Cell caption="filled">
          <Input defaultValue="pingdotgg/t3code" className="w-44" />
        </Cell>
        <Cell caption="focus">
          <Input data-focus-preview defaultValue="pingdotgg/t3" className="w-44" />
        </Cell>
        <Cell caption="mono">
          <Input font="mono" defaultValue="~/Development/t3" className="w-44" />
        </Cell>
        <Cell caption="invalid">
          <Input aria-invalid defaultValue="pingdotgg" className="w-44" />
        </Cell>
        <Cell caption="invalid, focus">
          <Input aria-invalid data-focus-preview defaultValue="pingdotgg" className="w-44" />
        </Cell>
        <Cell caption="disabled">
          <Input disabled placeholder="owner/repo" className="w-44" />
        </Cell>
      </Specimen>
      <Specimen label="Field error" source="<Input aria-invalid> <Text tone='destructive'>" stack>
        <div className="flex w-56 flex-col gap-1">
          <Input aria-invalid defaultValue="pingdotgg" />
          <Text variant="caption" tone="destructive">
            Use owner/repo
          </Text>
        </div>
      </Specimen>
      <Specimen label="Ghost input group" source="<InputGroup variant='ghost'>">
        <Cell caption="rest">
          <InputGroup variant="ghost" className="w-48">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput placeholder="Search" />
          </InputGroup>
        </Cell>
        <Cell caption="filled">
          <InputGroup variant="ghost" className="w-48">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput defaultValue="composer" />
          </InputGroup>
        </Cell>
        <Cell caption="focus">
          <InputGroup variant="ghost" className="w-48">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput data-focus-preview defaultValue="composer" />
          </InputGroup>
        </Cell>
      </Specimen>
      <Specimen label="Input group" source="<InputGroup> <InputGroupAddon align>">
        <InputGroup className="w-64">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput placeholder="Search branches…" />
          <InputGroupAddon align="inline-end">
            <Kbd>⌘K</Kbd>
          </InputGroupAddon>
        </InputGroup>
        <InputGroup className="w-48">
          <InputGroupInput defaultValue="30" />
          <InputGroupUnit>days</InputGroupUnit>
        </InputGroup>
        <InputGroup className="w-72">
          <InputGroupInput placeholder="https://github.com/…" />
          <InputGroupAddon align="inline-end">
            <Button size="xs" variant="secondary">
              Clone
            </Button>
          </InputGroupAddon>
        </InputGroup>
      </Specimen>
      <Specimen label="Textarea and number field" source="<Textarea> <NumberField>">
        <Textarea placeholder="Describe the change…" className="w-72" />
        <NumberField defaultValue={3} min={0} className="w-36">
          <NumberFieldGroup>
            <NumberFieldDecrement />
            <NumberFieldInput />
            <NumberFieldIncrement />
          </NumberFieldGroup>
        </NumberField>
      </Specimen>
      <Specimen label="Select" source="<Select> <SelectTrigger variant size>">
        {(["default", "ghost"] as const).map((variant) => (
          <Cell key={variant} caption={`variant ${variant}`}>
            <Select defaultValue="main" items={BRANCH_ITEMS}>
              <SelectTrigger variant={variant} className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {BRANCH_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </Cell>
        ))}
        <Cell caption="empty">
          <Select items={BRANCH_ITEMS}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Select a branch" />
            </SelectTrigger>
            <SelectPopup>
              {BRANCH_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Cell>
        <Cell caption="focus">
          <Select defaultValue="main" items={BRANCH_ITEMS}>
            <SelectTrigger data-focus-preview className="w-44">
              <SelectValue />
            </SelectTrigger>
          </Select>
        </Cell>
        <Cell caption="invalid">
          <Select items={BRANCH_ITEMS}>
            <SelectTrigger aria-invalid className="w-44">
              <SelectValue placeholder="Select a branch" />
            </SelectTrigger>
          </Select>
        </Cell>
        <Cell caption="disabled">
          <Select defaultValue="main" items={BRANCH_ITEMS} disabled>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
          </Select>
        </Cell>
        {(["xs", "compact", "sm"] as const).map((size) => (
          <Cell key={size} caption={`size ${size}`}>
            <Select defaultValue="high" items={EFFORT_ITEMS}>
              <SelectTrigger size={size} className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {EFFORT_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </Cell>
        ))}
      </Specimen>
    </Section>
  );
}

/* Badges and chips */

function BadgesSection() {
  return (
    <Section
      id="badges"
      title="Badges and chips"
      layer="primitive"
      description="Badge carries a state or a count. ContextChip is the inline reference inside running text (files, skills, pull requests); it sizes in em with the text around it."
    >
      <Specimen label="Badge variants" source="<Badge variant>">
        {BADGE_VARIANTS.map((variant) => (
          <Cell key={variant} caption={variant}>
            <Badge variant={variant}>{variant}</Badge>
          </Cell>
        ))}
      </Specimen>
      <Specimen label="Badge sizes" source="<Badge size>">
        {BADGE_SIZES.map((size) => (
          <Cell key={size} caption={size}>
            <Badge variant="secondary" size={size}>
              <BotIcon />
              Working
            </Badge>
          </Cell>
        ))}
      </Specimen>
      <Specimen label="Context chips" source="<ContextChip kind>">
        <p className="text-sm text-foreground">
          Look at{" "}
          <ContextChip kind="file">
            <FileIcon />
            <ContextChipLabel>ChatComposer.tsx</ContextChipLabel>
          </ContextChip>{" "}
          with{" "}
          <ContextChip kind="skill">
            <WrenchIcon />
            <ContextChipLabel>frontend-design</ContextChipLabel>
          </ContextChip>{" "}
          and{" "}
          <ContextChip kind="pr-open">
            <GitBranchIcon />
            <ContextChipLabel>#1234</ContextChipLabel>
          </ContextChip>{" "}
          then{" "}
          <ContextChip kind="terminal">
            <SquareTerminalIcon />
            <ContextChipLabel>vp test</ContextChipLabel>
          </ContextChip>
          .{" "}
          <ContextChip kind="file" state="unresolved">
            <FileIcon />
            <ContextChipLabel>missing.ts</ContextChipLabel>
          </ContextChip>{" "}
          <ContextChip kind="file" state="invalid">
            <CircleAlertIcon />
            <ContextChipLabel>too-large.bin</ContextChipLabel>
          </ContextChip>
        </p>
      </Specimen>
      <Specimen label="Key hints" source="<Kbd> <KbdGroup>">
        <Kbd>⌘K</Kbd>
        <KbdGroup>
          <Kbd>⌘</Kbd>
          <Kbd>⇧</Kbd>
          <Kbd>P</Kbd>
        </KbdGroup>
        <Kbd>Esc</Kbd>
        <Kbd>
          <ArrowUpIcon />
        </Kbd>
      </Specimen>
      <Specimen label="Diff stats" source="<DiffStatLabel>">
        <DiffStatLabel additions={42} deletions={18} />
        <DiffStatLabel additions={12} deletions={4} font="mono" layout="inline" />
      </Specimen>
    </Section>
  );
}

/* Status and loading */

function StatusSection() {
  return (
    <Section
      id="status"
      title="Status and loading"
      layer="primitive"
      description="Prefer the live label (a shimmer on the row's own text) over a spinner for work in progress. Spinners are for buttons and places with no label. Every animation here is duty-cycled so it does not repaint every frame."
    >
      <Specimen label="Spinner" source="<Spinner size tone>">
        {(["xs", "sm", "md", "lg"] as const).map((size) => (
          <Cell key={size} caption={size}>
            <Spinner size={size} />
          </Cell>
        ))}
        <Cell caption="tone muted">
          <Spinner size="md" tone="muted" />
        </Cell>
      </Specimen>
      <Specimen label="Live label" source="live-tool-shine">
        <span className="live-tool-shine text-sm">Running vp test run ChatComposer</span>
      </Specimen>
      <Specimen label="Status dot" source="<StatusDot tone size pulse ping label>">
        {(["neutral", "success", "warning", "danger", "info", "merged", "foreground"] as const).map(
          (tone) => (
            <Cell key={tone} caption={tone}>
              <StatusDot tone={tone} />
            </Cell>
          ),
        )}
        <Cell caption="pulse">
          <StatusDot tone="info" pulse />
        </Cell>
        <Cell caption="md ping">
          <StatusDot size="md" tone="warning" ping />
        </Cell>
        <Cell caption="md label">
          <StatusDot size="md" tone="success" label="Connected" />
        </Cell>
      </Specimen>
      <Specimen label="Skeleton" source="<Skeleton shape>" stack>
        <div className="flex w-72 items-center gap-3">
          <Skeleton shape="pill" className="size-8" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
        <Skeleton shape="card" className="h-16 w-72" />
      </Specimen>
    </Section>
  );
}

/* Groups */

function GroupsSection() {
  const [openSections, setOpenSections] = useState({ pinned: true, settled: false });
  return (
    <Section
      id="groups"
      title="Groups"
      layer="composed"
      description="Composed primitives own the joins between their children: shared borders, radii and separators. Put Buttons, Inputs or Select triggers inside; do not restyle the edges yourself."
    >
      <Specimen label="Button group" source="<Group> <GroupSeparator>">
        <Group>
          <Button variant="secondary">Commit</Button>
          <GroupSeparator />
          <Button variant="secondary" size="icon" aria-label="More">
            <PlusIcon />
          </Button>
        </Group>
        <Group>
          <Button variant="secondary" size="sm">
            Left
          </Button>
          <GroupSeparator />
          <Button variant="secondary" size="sm">
            Middle
          </Button>
          <GroupSeparator />
          <Button variant="secondary" size="sm">
            Right
          </Button>
        </Group>
        <Group orientation="vertical">
          <Button variant="secondary" size="sm">
            Top
          </Button>
          <GroupSeparator orientation="horizontal" />
          <Button variant="secondary" size="sm">
            Bottom
          </Button>
        </Group>
      </Specimen>
      <Specimen label="Input and button" source="<Group>">
        <Group>
          <Input placeholder="Branch name" className="w-48" />
          <GroupSeparator />
          <Button variant="secondary">Create</Button>
        </Group>
      </Specimen>
      <Specimen label="Collapsible section header" source="<CollapsibleSectionHeader tone>" stack>
        <div className="w-72">
          <CollapsibleSectionHeader
            expanded={openSections.pinned}
            onClick={() => setOpenSections((s) => ({ ...s, pinned: !s.pinned }))}
          >
            Pinned
          </CollapsibleSectionHeader>
          <CollapsibleSectionHeader
            expanded={openSections.settled}
            tone="settled"
            accessory={<SectionHeaderStatus>2 failed</SectionHeaderStatus>}
            onClick={() => setOpenSections((s) => ({ ...s, settled: !s.settled }))}
          >
            Settled
          </CollapsibleSectionHeader>
          {(["info", "emphasized", "accent"] as const).map((tone) => (
            <CollapsibleSectionHeader key={tone} expanded tone={tone}>
              {tone}
            </CollapsibleSectionHeader>
          ))}
        </div>
      </Specimen>
      <Specimen label="Labeled section" source="<LabeledSection label>" stack>
        <div className="w-72">
          <LabeledSection label="Local servers">
            <Button variant="secondary" size="sm">
              localhost:5173
            </Button>
            <Button variant="secondary" size="sm">
              localhost:3000
            </Button>
          </LabeledSection>
        </div>
      </Specimen>
      <Specimen label="Separator" source="<Separator>">
        <div className="flex h-8 w-72 items-center gap-3 text-sm text-muted-foreground">
          Left
          <Separator orientation="vertical" />
          Right
        </div>
      </Specimen>
    </Section>
  );
}

/* Menus and overlays */

function OverlaysSection() {
  const [effort, setEffort] = useState("high");
  const [fastMode, setFastMode] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <Section
      id="overlays"
      title="Menus, popovers and dialogs"
      layer="primitive"
      description="Every floating surface shares the popover recipe. Triggers render a Button (or SelectButton for a picker) through render; never style the trigger element itself."
    >
      <Specimen label="Menu" source="<Menu> <MenuItem variant>">
        <Menu>
          <MenuTrigger render={<SelectButton className="w-56" />}>maria/composer-tray</MenuTrigger>
          <MenuPopup align="start">
            <MenuGroup>
              <MenuGroupLabel>Reasoning</MenuGroupLabel>
              <MenuRadioGroup value={effort} onValueChange={setEffort}>
                <MenuRadioItem value="low">Low</MenuRadioItem>
                <MenuRadioItem value="medium">Medium</MenuRadioItem>
                <MenuRadioItem value="high">High</MenuRadioItem>
              </MenuRadioGroup>
            </MenuGroup>
            <MenuSeparator />
            <MenuCheckboxItem variant="switch" checked={fastMode} onCheckedChange={setFastMode}>
              Fast mode
            </MenuCheckboxItem>
            <MenuSeparator />
            <MenuItem>
              <CopyIcon />
              Copy branch name
              <MenuShortcut>⌘C</MenuShortcut>
            </MenuItem>
            <MenuItem variant="destructive">
              <Trash2Icon />
              Delete branch
            </MenuItem>
          </MenuPopup>
        </Menu>
        <Menu>
          <MenuTrigger render={<Button variant="ghost" size="icon" aria-label="Thread actions" />}>
            <SettingsIcon />
          </MenuTrigger>
          <MenuPopup>
            <MenuItem>
              <PinIcon />
              Pin
            </MenuItem>
            <MenuItem>
              <ArchiveIcon />
              Settle
            </MenuItem>
          </MenuPopup>
        </Menu>
      </Specimen>
      <Specimen label="Tooltip" source="<Tooltip> <TooltipPopup variant>">
        {(["default", "popover", "code"] as const).map((variant) => (
          <Tooltip key={variant}>
            <TooltipTrigger render={<Button variant="secondary" size="sm" />}>
              {variant}
            </TooltipTrigger>
            <TooltipPopup variant={variant}>
              {variant === "code" ? "pnpm vitest run ChatComposer" : "Attach files"}{" "}
              {variant === "default" ? <Kbd>⌘U</Kbd> : null}
            </TooltipPopup>
          </Tooltip>
        ))}
      </Specimen>
      <Specimen label="Popover" source="<Popover> <PopoverPopup>">
        <Popover>
          <PopoverTrigger render={<Button variant="secondary" size="sm" />}>
            Open popover
          </PopoverTrigger>
          <PopoverPopup>
            <div className="flex w-64 flex-col gap-2 py-2">
              <PopoverTitle>Remote threads</PopoverTitle>
              <p className="text-sm text-muted-foreground">
                Threads that ran on another machine stay there until you open them.
              </p>
            </div>
          </PopoverPopup>
        </Popover>
      </Specimen>
      <Specimen label="Dialogs" source="<Dialog> <AlertDialog>">
        <Dialog>
          <DialogTrigger render={<Button variant="secondary" size="sm" />}>Dialog</DialogTrigger>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>Rename thread</DialogTitle>
              <DialogDescription>Names show in the sidebar and the tab.</DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <Input defaultValue="Composer tray redesign" />
            </DialogPanel>
            <DialogFooter>
              <Button variant="secondary">Cancel</Button>
              <Button>Save</Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
        <Button variant="destructive-outline" size="sm" onClick={() => setConfirmOpen(true)}>
          Alert dialog
        </Button>
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete thread?</AlertDialogTitle>
              <AlertDialogDescription>
                This deletes “Composer tray redesign” and its chat history. You can't undo this.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="secondary" />}>Cancel</AlertDialogClose>
              <AlertDialogClose render={<Button variant="destructive" />}>
                Delete thread
              </AlertDialogClose>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      </Specimen>
    </Section>
  );
}

/* Command palette */

const PALETTE_GROUPS: ReadonlyArray<CommandPaletteGroup> = [
  {
    value: "actions",
    label: "Actions",
    items: [
      paletteItem("new-thread", "New thread", <PlusIcon />, "Start a thread in this project"),
      paletteItem("add-project", "Add project", <FolderIcon />),
      paletteItem("settings", "Open settings", <SettingsIcon />),
      paletteItem("theme", "Change theme", <PaletteIcon />, "Dark, light, or a custom theme"),
    ],
  },
  {
    value: "threads",
    label: "Recent threads",
    items: [
      paletteItem("t1", "Composer tray redesign", <BotIcon />, "maria/composer-tray", "2m"),
      paletteItem("t2", "Nightly typecheck", <BotIcon />, "main", "1h"),
      paletteItem("t3", "Model picker polish", <BotIcon />, "julius/picker", "3d"),
    ],
  },
];

function paletteItem(
  value: string,
  title: string,
  icon: ReactNode,
  description?: string,
  timestamp?: string,
): CommandPaletteActionItem {
  return {
    kind: "action",
    value,
    title,
    icon,
    searchTerms: [title],
    ...(description ? { description } : {}),
    ...(timestamp ? { timestamp } : {}),
    run: async () => {
      toastManager.add({ type: "info", title: `Ran “${title}”` });
    },
  };
}

function filterPaletteGroups(query: string): ReadonlyArray<CommandPaletteGroup> {
  const needle = query.trim().toLowerCase();
  if (!needle) return PALETTE_GROUPS;
  return PALETTE_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) =>
      item.searchTerms.some((term) => term.toLowerCase().includes(needle)),
    ),
  })).filter((group) => group.items.length > 0);
}

/**
 * The ui/command parts with the palette's result rows. autoFocus is off so the
 * page does not jump here on load; CommandPaletteContent always takes focus.
 */
function InlinePaletteDemo() {
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState<string | null>(null);
  return (
    <Command
      aria-label="Command palette parts"
      mode="none"
      value={query}
      onValueChange={setQuery}
      onItemHighlighted={(value) => setHighlighted(typeof value === "string" ? value : null)}
    >
      <CommandInput autoFocus={false} placeholder="Search threads, projects, and commands…" />
      <CommandPanel className="max-h-80">
        <CommandPaletteResults
          groups={filterPaletteGroups(query)}
          highlightedItemValue={highlighted}
          isActionsOnly={false}
          keybindings={[]}
          onExecuteItem={(item) => {
            if (item.kind === "action") void item.run();
          }}
        />
      </CommandPanel>
      <CommandFooter>
        <KbdGroup>
          <Kbd>Enter</Kbd>
          <span>Run</span>
        </KbdGroup>
      </CommandFooter>
    </Command>
  );
}

/** The real palette chrome and result rows over a static item list. */
function PaletteDemo() {
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const groups = filterPaletteGroups(query);
  return (
    <CommandPaletteContent
      aria-label="Command palette demo"
      footerActionLabel="Run"
      inputProps={{ placeholder: "Search threads, projects, and commands…" }}
      mode="none"
      value={query}
      onValueChange={setQuery}
      onItemHighlighted={(value) => setHighlighted(typeof value === "string" ? value : null)}
    >
      <CommandPaletteResults
        groups={groups}
        highlightedItemValue={highlighted}
        isActionsOnly={false}
        keybindings={[]}
        onExecuteItem={(item) => {
          if (item.kind === "action") void item.run();
        }}
      />
    </CommandPaletteContent>
  );
}

function PaletteSection() {
  return (
    <Section
      id="palette"
      title="Command palette"
      layer="meta"
      description="Two layers. ui/command holds the parts (input, panel, rows, footer). CommandPaletteContent composes them into the palette chrome, and a palette mode supplies only its groups. Every search surface (files, threads, add project) reuses that chrome instead of building its own."
    >
      <Specimen label="Parts" source="<Command> <CommandInput> <CommandPanel> <CommandFooter>">
        <div className="w-full max-w-xl overflow-hidden rounded-pane surface-palette">
          <InlinePaletteDemo />
        </div>
      </Specimen>
      <Specimen
        label="Palette in its dialog"
        source="<CommandDialogPopup> <CommandPaletteContent> <CommandPaletteResults>"
      >
        <CommandDialog>
          <CommandDialogTrigger render={<Button variant="secondary" size="sm" />}>
            <SearchIcon />
            Open palette
          </CommandDialogTrigger>
          <CommandDialogPopup aria-label="Command palette demo" className="overflow-hidden">
            <PaletteDemo />
          </CommandDialogPopup>
        </CommandDialog>
      </Specimen>
    </Section>
  );
}

/* Feedback */

function FeedbackSection() {
  return (
    <Section
      id="feedback"
      title="Feedback"
      layer="primitive + meta"
      description="Alert is an in-flow notice with icon, title, description and action slots it lays out itself. Toasts come from toastManager. Empty is a slot-based empty state."
    >
      <Specimen label="Alert variants" source="<Alert variant>" stack>
        {ALERT_VARIANTS.map((variant) => (
          <Alert key={variant} variant={variant} className="w-full max-w-lg">
            {variant === "error" || variant === "warning" ? <TriangleAlertIcon /> : <BellIcon />}
            <AlertTitle>
              {variant === "default" ? "Some requests are slow" : `${variant} alert`}
            </AlertTitle>
            <AlertDescription>Reconnect this device to keep working on it.</AlertDescription>
            <AlertAction>
              <Button size="xs" variant="secondary">
                Retry
              </Button>
            </AlertAction>
          </Alert>
        ))}
      </Specimen>
      <Specimen label="Toasts" source="toastManager.add({ type })">
        {(["success", "error", "info", "warning", "loading"] as const).map((type) => (
          <Button
            key={type}
            variant="secondary"
            size="sm"
            onClick={() =>
              toastManager.add({
                type,
                title:
                  type === "success"
                    ? "Pull request approved"
                    : type === "error"
                      ? "The review could not be submitted"
                      : type === "warning"
                        ? "Update required"
                        : type === "loading"
                          ? "Downloading runtime"
                          : "Some requests are slow",
                description:
                  type === "error"
                    ? "Your draft is kept. Try again when the host is reachable."
                    : undefined,
              })
            }
          >
            {type}
          </Button>
        ))}
      </Specimen>
      <Specimen label="Empty state" source="<Empty size> <EmptyMedia variant>">
        <Stage>
          <Empty size="compact">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GlobeIcon />
              </EmptyMedia>
              <EmptyTitle>No preview yet</EmptyTitle>
              <EmptyDescription>
                Start a dev server or open a URL. Agents can open pages here too.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="secondary" size="sm">
                Open URL
              </Button>
            </EmptyContent>
          </Empty>
        </Stage>
      </Specimen>
    </Section>
  );
}

/* Work log */

function WorkLogSection() {
  const [expanded, setExpanded] = useState(true);
  return (
    <Section
      id="worklog"
      title="Work log"
      layer="meta"
      description="The model for a strict meta component: rows take icon, label and trailing slots and nothing else. No className, no style; geometry, spacing and hover all belong to the component."
    >
      <Specimen label="Rows and groups" source="<WorkLogBlock> <WorkLogRow> <WorkLogList>">
        <Stage width="lg">
          <WorkLogBlock>
            <WorkLogRow
              icon={<FileIcon className="size-3.5 text-muted-foreground" />}
              label={
                <>
                  Read <span className="text-foreground">ChatComposer.tsx</span>
                </>
              }
            />
          </WorkLogBlock>
          <WorkLogBlock>
            <WorkLogRow
              icon={<FilePenIcon className="size-3.5 text-muted-foreground" />}
              label={
                <>
                  Edit <span className="text-foreground">ChatComposer.tsx</span>
                </>
              }
              trailing={<DiffStatLabel additions={42} deletions={18} layout="inline" />}
            />
          </WorkLogBlock>
          <WorkLogBlock>
            <WorkLogRow
              icon={<SquareTerminalIcon className="size-3.5 text-muted-foreground" />}
              label={<span className="live-tool-shine">Running pnpm vitest run ChatComposer</span>}
            />
          </WorkLogBlock>
          <WorkLogBlock layout="group-header" continues>
            <WorkLogButton
              icon={<ListTodoIcon className="size-3.5 text-muted-foreground" />}
              label="Read 3 files and ran 2 commands"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            />
          </WorkLogBlock>
          {expanded ? (
            <WorkLogBlock layout="group-content">
              <WorkLogList>
                {["ChatComposer.tsx", "composerFooterLayout.ts", "ComposerBanner.tsx"].map(
                  (file) => (
                    <WorkLogRow
                      key={file}
                      icon={<FileIcon className="size-3.5 text-muted-foreground" />}
                      label={
                        <>
                          Read <span className="text-foreground">{file}</span>
                        </>
                      }
                    />
                  ),
                )}
              </WorkLogList>
            </WorkLogBlock>
          ) : null}
          <WorkLogBlock>
            <WorkLogRow
              icon={<SquareTerminalIcon className="size-3.5 text-muted-foreground" />}
              label="Ran pnpm vitest run ChatComposer"
            >
              <WorkLogDetails kind="panel">
                <code className="font-mono text-xs text-muted-foreground">✓ 42 passed (1.8s)</code>
              </WorkLogDetails>
            </WorkLogRow>
          </WorkLogBlock>
          <TimelineSystemDivider label="Context compacted" detail="92k → 14k tokens" />
          <TimelineSystemDivider label="Run interrupted" tone="danger" />
        </Stage>
      </Specimen>
    </Section>
  );
}

/* Composer parts */

function ComposerSection() {
  return (
    <Section
      id="composer"
      title="Composer parts"
      layer="meta"
      description="The composer's status lines and request cards. ComposerBanner rows lay out icon, content and actions on one grid."
    >
      <Specimen label="Status lines" source="<ComposerBanner.Root variant>">
        <Stage width="lg">
          <div className="flex flex-col overflow-hidden rounded-card surface-tray">
            {(["default", "info", "warning", "error", "success"] as const).map((variant) => (
              <ComposerBanner.Root key={variant} variant={variant}>
                <ComposerBanner.Row>
                  <ComposerBanner.Icon>
                    {variant === "error" || variant === "warning" ? (
                      <TriangleAlertIcon />
                    ) : (
                      <BellIcon />
                    )}
                  </ComposerBanner.Icon>
                  <ComposerBanner.Content>
                    <span className="truncate text-foreground">{variant} status line</span>
                    <ComposerBanner.Separator />
                    <span className="truncate text-muted-foreground">Resets 4:00 PM</span>
                  </ComposerBanner.Content>
                  <ComposerBanner.Actions>
                    <Button size="xs" variant="secondary">
                      Action
                    </Button>
                  </ComposerBanner.Actions>
                </ComposerBanner.Row>
              </ComposerBanner.Root>
            ))}
          </div>
        </Stage>
      </Specimen>
      <Specimen label="Tray actions" source="Button in the tray">
        <Stage>
          <div className="flex items-center gap-1 rounded-card p-2 surface-tray">
            <Button variant="ghost" size="icon-sm" aria-label="Attach">
              <PaperclipIcon />
            </Button>
            <Button variant="ghost-muted" size="xs">
              <HammerIcon />
              Build
            </Button>
            <span className="flex-1" />
            <Button variant="ghost" size="icon-sm" aria-label="Dictate">
              <MicIcon />
            </Button>
            <Button size="icon-sm" aria-label="Send">
              <ArrowUpIcon />
            </Button>
          </div>
        </Stage>
      </Specimen>
    </Section>
  );
}
