// Modes on the selected frame or element (ADR 0037). A frame's mode is its root's; the rows show
// a mode the node inherits and where from. Colour scheme always shows; other groups show once
// set, and the add menu sets one.
import { MoonIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../../../components/ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  DisclosureRow,
  DisclosureRowTrigger,
} from "../../../components/ui/collapsible";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../../../components/ui/menu";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Text } from "../../../components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../../components/ui/tooltip";
import { FieldRow } from "./fields";
import { COLOR_SCHEME_ROW, type ModeChange, type ModeRow } from "./modeRows";

export function ModesSection(props: {
  readonly rows: ReadonlyArray<ModeRow>;
  /** The theme's dark mode follows the system only, so frames preview it canvas-wide. */
  readonly systemDark: boolean;
  /** The selection is a frame's root. */
  readonly frame: boolean;
  readonly disabled: boolean;
  readonly onChange: (change: ModeChange) => void;
}) {
  const [open, setOpen] = useState(true);
  const shown = props.rows.filter((row) => row.id === COLOR_SCHEME_ROW || row.source !== "base");
  const hidden = props.rows.filter((row) => !shown.includes(row));
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <DisclosureRow>
        <DisclosureRowTrigger icon={<MoonIcon />}>
          {props.frame ? "Frame mode" : "Mode"}
        </DisclosureRowTrigger>
        {hidden.length > 0 && !props.disabled ? (
          <Menu>
            <MenuTrigger
              render={<Button variant="ghost" size="icon-sm" />}
              aria-label="Set another mode"
            >
              <PlusIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              {hidden.map((row) => (
                <MenuSub key={row.id}>
                  <MenuSubTrigger>{row.label}</MenuSubTrigger>
                  <MenuSubPopup>
                    {row.options.map((option) => (
                      <MenuItem
                        key={option.id}
                        disabled={option.change === null}
                        onClick={() => option.change && props.onChange(option.change)}
                      >
                        {option.label}
                      </MenuItem>
                    ))}
                  </MenuSubPopup>
                </MenuSub>
              ))}
            </MenuPopup>
          </Menu>
        ) : null}
      </DisclosureRow>
      <CollapsiblePanel>
        <div className="flex flex-col gap-2 px-1 pt-1 pb-2">
          {shown.map((row) => (
            <ModeRowField
              key={row.id}
              row={row}
              frame={props.frame}
              disabled={props.disabled}
              onChange={props.onChange}
            />
          ))}
          {props.systemDark ? (
            <Text variant="caption" tone="muted">
              Dark follows the viewer's system in this theme. Use Preview as dark to see it.
            </Text>
          ) : null}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function ModeRowField(props: {
  readonly row: ModeRow;
  readonly frame: boolean;
  readonly disabled: boolean;
  readonly onChange: (change: ModeChange) => void;
}) {
  const { row } = props;
  const selected = row.options.find((option) => option.selected);
  const blocked = row.options.find((option) => option.hint !== null);
  return (
    <div className="flex flex-col gap-1">
      <FieldRow
        label={row.label}
        marks={
          row.clear ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost-muted"
                    size="icon-micro"
                    aria-label={`Clear ${row.label.toLowerCase()}`}
                    disabled={props.disabled}
                    onClick={() => props.onChange(row.clear!)}
                  />
                }
              >
                <XIcon aria-hidden />
              </TooltipTrigger>
              <TooltipPopup>
                {props.frame ? "Clear the frame's mode." : "Clear: follow the parent again."}
              </TooltipPopup>
            </Tooltip>
          ) : null
        }
      >
        <Select
          value={selected?.id ?? null}
          disabled={props.disabled}
          onValueChange={(next) => {
            const option = row.options.find((entry) => entry.id === next);
            if (option && !option.selected && option.change) props.onChange(option.change);
          }}
        >
          <SelectTrigger size="compact" aria-label={row.label}>
            <SelectValue>{selected?.label ?? "Default"}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {row.options.map((option) => (
              <SelectItem key={option.id} value={option.id} disabled={option.change === null}>
                {option.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </FieldRow>
      {row.from ? (
        <Text variant="caption" tone="dim">
          {row.from.frame ? "From the frame" : `From ${row.from.nodeId}`}
        </Text>
      ) : null}
      {blocked ? (
        <Text variant="caption" tone="dim">
          {`${blocked.label} isn't available here. ${blocked.hint}`}
        </Text>
      ) : null}
    </div>
  );
}
