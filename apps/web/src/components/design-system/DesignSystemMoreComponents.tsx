import {
  CircleXIcon,
  Columns2Icon,
  EllipsisIcon,
  EyeIcon,
  FolderIcon,
  PaletteIcon,
  PlusIcon,
  SearchIcon,
  SquareDashedIcon,
  SunIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";

import { hexToHsv, hsvToHex, type HsvColor } from "../../lib/color";
import { Avatar, AvatarStack } from "../ui/avatar";
import { Badge } from "../ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbPage,
  BreadcrumbParent,
  BreadcrumbSeparator,
  BreadcrumbSwitcher,
} from "../ui/breadcrumb";
import { Button } from "../ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  DisclosureRow,
  DisclosureRowTrigger,
} from "../ui/collapsible";
import {
  ColorField,
  ColorFieldInput,
  ColorFieldOpacity,
  ColorFieldSwatch,
  ColorHueSlider,
  ColorSaturationValuePlane,
} from "../ui/color-picker";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Kbd } from "../ui/kbd";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import {
  NumberField,
  NumberFieldGroup,
  NumberFieldInput,
  NumberFieldScrub,
  NumberFieldUnit,
} from "../ui/number-field";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Slider, SliderLabel, SliderValue } from "../ui/slider";
import { StatusDot } from "../ui/status-dot";

/* Local copies of the catalog's layout helpers, so this section stays in its own file. */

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

const AVATAR_SIZES = ["xs", "sm", "md", "lg"] as const;
const FIELD_STATES = ["Default", "Focused", "Agent", "Mixed", "Disabled"] as const;
const PAGES = ["Design system", "Pricing", "Changelog"] as const;

function focusPreview(state: string) {
  return state === "Focused" ? "" : undefined;
}

function BreadcrumbDemo() {
  const [page, setPage] = useState<string>(PAGES[0]);
  return (
    <Breadcrumb>
      <BreadcrumbItem>
        <BreadcrumbParent>
          <FolderIcon />
          loucode
        </BreadcrumbParent>
      </BreadcrumbItem>
      <BreadcrumbSeparator />
      <BreadcrumbItem>
        <Menu>
          <MenuTrigger render={<BreadcrumbSwitcher />}>{page}</MenuTrigger>
          <MenuPopup align="start">
            {PAGES.map((name) => (
              <MenuItem key={name} onClick={() => setPage(name)}>
                {name}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      </BreadcrumbItem>
    </Breadcrumb>
  );
}

function ColorFieldDemo() {
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv("#2f8cff"));
  const hex = hsvToHex(hsv.h, hsv.s, hsv.v);
  return (
    <ColorField>
      <Popover>
        <PopoverTrigger render={<ColorFieldSwatch color={hex} aria-label="Pick fill colour" />} />
        <PopoverPopup align="start">
          <div className="flex w-56 flex-col gap-3">
            <ColorSaturationValuePlane label="Fill" value={hsv} onChange={setHsv} />
            <ColorHueSlider
              label="Fill hue"
              value={hsv.h}
              onChange={(h) => setHsv({ ...hsv, h })}
            />
          </div>
        </PopoverPopup>
      </Popover>
      <ColorFieldInput
        aria-label="Fill hex"
        value={hex}
        onValueChange={(next) => setHsv(hexToHsv(next))}
      />
      <ColorFieldOpacity>100%</ColorFieldOpacity>
    </ColorField>
  );
}

function InspectorField({
  label,
  defaultValue,
  unit,
  agent = false,
}: {
  label: ReactNode;
  defaultValue: number;
  unit?: string;
  agent?: boolean;
}) {
  return (
    <NumberField size="inspector" defaultValue={defaultValue}>
      <NumberFieldGroup>
        <NumberFieldScrub>{label}</NumberFieldScrub>
        <NumberFieldInput aria-label={typeof label === "string" ? label : "Padding"} />
        {unit ? <NumberFieldUnit>{unit}</NumberFieldUnit> : null}
        {agent ? <StatusDot tone="agent" /> : null}
      </NumberFieldGroup>
    </NumberField>
  );
}

function InspectorDemo() {
  const [opacity, setOpacity] = useState(100);
  return (
    <div className="flex w-68 flex-col gap-0.5 rounded-card bg-card p-2">
      <Collapsible defaultOpen>
        <DisclosureRow>
          <DisclosureRowTrigger icon={<Columns2Icon />}>Layout</DisclosureRowTrigger>
          <Button variant="ghost" size="icon-sm" aria-label="Layout options">
            <EllipsisIcon />
          </Button>
        </DisclosureRow>
        <CollapsiblePanel>
          <div className="flex flex-col gap-2 px-1 pt-1 pb-2">
            <div className="flex gap-2">
              <InspectorField label="W" defaultValue={1440} />
              <InspectorField label="H" defaultValue={900} />
            </div>
            <div className="flex gap-2">
              <InspectorField label={<SquareDashedIcon />} defaultValue={10} unit="px" agent />
              <InspectorField label="G" defaultValue={24} unit="px" />
            </div>
          </div>
        </CollapsiblePanel>
      </Collapsible>
      <Collapsible defaultOpen>
        <DisclosureRow divider>
          <DisclosureRowTrigger icon={<PaletteIcon />}>Fill</DisclosureRowTrigger>
          <Button variant="ghost" size="icon-sm" aria-label="Add fill">
            <PlusIcon />
          </Button>
        </DisclosureRow>
        <CollapsiblePanel>
          <div className="flex flex-col gap-2 px-1 pt-1 pb-2">
            <ColorFieldDemo />
          </div>
        </CollapsiblePanel>
      </Collapsible>
      <Collapsible defaultOpen>
        <DisclosureRow divider>
          <DisclosureRowTrigger icon={<SunIcon />}>Appearance</DisclosureRowTrigger>
          <Button variant="ghost" size="icon-sm" aria-label="Add effect">
            <PlusIcon />
          </Button>
        </DisclosureRow>
        <CollapsiblePanel>
          <div className="px-1 pt-1 pb-2">
            <Slider
              value={opacity}
              onValueChange={setOpacity}
              format={{ style: "unit", unit: "percent", maximumFractionDigits: 0 }}
            >
              <SliderLabel>Opacity</SliderLabel>
              <SliderValue />
            </Slider>
          </div>
        </CollapsiblePanel>
      </Collapsible>
      <Collapsible>
        <DisclosureRow>
          <DisclosureRowTrigger icon={<EyeIcon />} summary="Blur 12">
            Effects
          </DisclosureRowTrigger>
          <Button variant="ghost" size="icon-sm" aria-label="Add effect">
            <PlusIcon />
          </Button>
        </DisclosureRow>
        <CollapsiblePanel>
          <div className="px-1 pt-1 pb-2">
            <InspectorField label="B" defaultValue={12} unit="px" />
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}

export function MoreComponentsSection() {
  const [search, setSearch] = useState("");
  return (
    <Section
      id="more-components"
      title="More components"
      layer="Paper"
      description="People, breadcrumb, slider, disclosure rows, the pill search field and the inspector fields. People are initials on the thumb fill or the solid violet agent mark; inspector parts are 28px fills at 12px with tabular numbers, and an agent's edit is a violet dot, never a tinted field."
    >
      <Specimen label="Avatar" source="<Avatar name size kind='agent' provider>">
        <div className="flex items-end gap-6">
          <div className="flex items-center gap-3">
            {AVATAR_SIZES.map((size) => (
              <Cell key={size} caption={size}>
                <Avatar name="Lou Ortega" size={size} />
              </Cell>
            ))}
          </div>
          <div className="flex items-center gap-3">
            {AVATAR_SIZES.map((size) => (
              <Cell key={size} caption={size}>
                <Avatar kind="agent" name="Claude" provider="claude" size={size} />
              </Cell>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <Cell caption="codex">
              <Avatar kind="agent" name="Codex" provider="openai" />
            </Cell>
            <Cell caption="cursor">
              <Avatar kind="agent" name="Cursor" provider="cursor-ai" />
            </Cell>
            <Cell caption="other">
              <Avatar kind="agent" name="Agent" />
            </Cell>
          </div>
        </div>
      </Specimen>

      <Specimen label="AvatarStack" source="<AvatarStack size ring more>">
        <div className="flex items-center gap-8 rounded-card bg-card p-4">
          <Cell caption="md, +2">
            <AvatarStack more="+2">
              <Avatar name="Lou Ortega" />
              <Avatar name="Jess Moss" />
              <Avatar kind="agent" name="Claude" provider="claude" />
            </AvatarStack>
          </Cell>
          <Cell caption="xs">
            <AvatarStack size="xs">
              <Avatar name="Lou Ortega" />
              <Avatar name="Jess Moss" />
              <Avatar kind="agent" name="Claude" provider="claude" />
            </AvatarStack>
          </Cell>
          <Cell caption="lg, +5">
            <AvatarStack size="lg" more="+5">
              <Avatar name="Lou Ortega" />
              <Avatar name="Jess Moss" />
              <Avatar kind="agent" name="Claude" provider="claude" />
            </AvatarStack>
          </Cell>
        </div>
      </Specimen>

      <Specimen
        label="Breadcrumb"
        source="<Breadcrumb> <BreadcrumbParent> <BreadcrumbSeparator> <BreadcrumbSwitcher>"
        stack
      >
        <BreadcrumbDemo />
        <Breadcrumb>
          <BreadcrumbItem>
            <BreadcrumbParent>
              <FolderIcon />
              loucode
            </BreadcrumbParent>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbSwitcher data-popup-open="">Pricing</BreadcrumbSwitcher>
          </BreadcrumbItem>
        </Breadcrumb>
        <Breadcrumb>
          <BreadcrumbItem>
            <BreadcrumbParent>
              <FolderIcon />
              loucode
            </BreadcrumbParent>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Changelog</BreadcrumbPage>
          </BreadcrumbItem>
        </Breadcrumb>
        <Caption>Live switcher, open, and a plain current page</Caption>
      </Specimen>

      <Specimen label="Pill search" source="<InputGroup shape='pill' size='comfortable'>" stack>
        <InputGroup shape="pill" size="comfortable" className="w-80">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput placeholder="Search files, layers and threads" />
          <InputGroupAddon align="inline-end">
            <Kbd>⌘K</Kbd>
          </InputGroupAddon>
        </InputGroup>
        <InputGroup shape="pill" className="w-56">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search layers"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
          <InputGroupAddon align="inline-end">
            {search ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Clear search"
                onClick={() => setSearch("")}
              >
                <CircleXIcon />
              </Button>
            ) : (
              <Kbd>⌘F</Kbd>
            )}
          </InputGroupAddon>
        </InputGroup>
        <Caption>Comfortable for command entry, the default size in title bars</Caption>
      </Specimen>

      <Specimen
        label="Inspector fields"
        source="<NumberField size='inspector'> <ColorField> <Slider>"
      >
        <StateGrid columns={FIELD_STATES}>
          <Caption>Number</Caption>
          {FIELD_STATES.map((state) => (
            <NumberField
              key={state}
              size="inspector"
              className="w-32"
              {...(state === "Mixed" ? { value: null } : { defaultValue: 1440 })}
              disabled={state === "Disabled"}
            >
              <NumberFieldGroup>
                <NumberFieldScrub>W</NumberFieldScrub>
                <NumberFieldInput
                  aria-label="Width"
                  placeholder="Mixed"
                  data-focus-preview={focusPreview(state)}
                />
                {state === "Agent" ? <StatusDot tone="agent" /> : null}
              </NumberFieldGroup>
            </NumberField>
          ))}
          <Caption>Color</Caption>
          {FIELD_STATES.map((state) =>
            state === "Mixed" ? (
              <span key={state} />
            ) : (
              <ColorField key={state} className="w-32" disabled={state === "Disabled"}>
                <ColorFieldSwatch color="#2f8cff" aria-label="Pick colour" />
                <ColorFieldInput
                  aria-label="Hex"
                  value="#2f8cff"
                  onValueChange={() => {}}
                  disabled={state === "Disabled"}
                  data-focus-preview={focusPreview(state)}
                />
                {state === "Agent" ? <StatusDot tone="agent" /> : null}
              </ColorField>
            ),
          )}
          <Caption>Slider</Caption>
          {FIELD_STATES.map((state) =>
            state === "Mixed" ? (
              <span key={state} />
            ) : (
              <Slider
                key={state}
                className="w-32"
                defaultValue={state === "Agent" ? 72 : 40}
                disabled={state === "Disabled"}
                aria-label="Opacity"
                data-focus-preview={focusPreview(state)}
              />
            ),
          )}
        </StateGrid>
      </Specimen>

      <Specimen
        label="Disclosure rows"
        source="<Collapsible> <DisclosureRow> <DisclosureRowTrigger>"
      >
        <div className="flex w-68 flex-col gap-1 rounded-card bg-card p-2">
          <Collapsible defaultOpen>
            <DisclosureRow>
              <DisclosureRowTrigger>Stroke</DisclosureRowTrigger>
              <Button variant="ghost" size="icon-sm" aria-label="Add stroke">
                <PlusIcon />
              </Button>
            </DisclosureRow>
          </Collapsible>
          <Collapsible>
            <DisclosureRow>
              <DisclosureRowTrigger summary="1px inside">Stroke</DisclosureRowTrigger>
              <Button variant="ghost" size="icon-sm" aria-label="Add stroke">
                <PlusIcon />
              </Button>
            </DisclosureRow>
          </Collapsible>
          <Collapsible defaultOpen>
            <DisclosureRow>
              <DisclosureRowTrigger data-focus-preview="">Stroke</DisclosureRowTrigger>
              <Button variant="ghost" size="icon-sm" aria-label="Add stroke">
                <PlusIcon />
              </Button>
            </DisclosureRow>
          </Collapsible>
        </div>
        <Caption>Open, folded with a summary, focused</Caption>
      </Specimen>

      <Specimen label="Inspector, live" source="Paper 'Inspector parts'">
        <InspectorDemo />
      </Specimen>
    </Section>
  );
}
