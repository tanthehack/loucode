// The context bar pinned at the top of the inspector (ADRs 0017, 0036): the selected layer, and
// where edits land. The target follows the view Lou edits in unless a breakpoint is pinned; the
// forced state is shown on the selection's render and is part of the target. Tinted when not Base.
import { DESIGN_STYLE_STATES, type DesignStyleState } from "@t3tools/contracts/designCanvas";
import { targetForWidth, targetLabel } from "@t3tools/design-core/breakpoints";
import { ChevronDownIcon, HashIcon, LockIcon, MonitorIcon } from "lucide-react";

import { Button } from "../../../components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../../../components/ui/menu";
import { StatusDot } from "../../../components/ui/status-dot";
import { Text } from "../../../components/ui/text";
import type { FrameLock } from "../editing/editPipeline";
import { editViewOf, useDesignSelectionStore } from "../selectionStore";

const FOLLOW = "follow";
const BASE = "base";
const NO_STATE = "none";

export function ContextBar(props: {
  readonly name: string;
  readonly tag: string | null;
  /** False when the target doesn't show at this view's width. */
  readonly targetApplies: boolean;
  readonly lock: FrameLock | null;
}) {
  const selection = useDesignSelectionStore();
  const { target, breakpoints, pin, forcedState } = selection;
  const isBase = target.breakpoint === undefined && target.state === undefined;
  const followed = targetForWidth(breakpoints, editViewOf(selection).width);
  const breakpointValue =
    pin === null ? FOLLOW : pin.breakpoint === null ? BASE : String(pin.breakpoint);

  return (
    <div className="mx-2 mt-2 flex flex-col gap-1">
      <div className="flex h-8 items-center gap-2 rounded-control bg-field ps-2 pe-1">
        <HashIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <Text variant="meta" tone="strong" truncate>
          {props.name}
        </Text>
        {props.tag ? (
          <Text variant="caption" tone="dim" mono>
            {`<${props.tag}>`}
          </Text>
        ) : null}
        <span className="min-w-0 flex-1" />
        <Menu>
          <MenuTrigger
            render={<Button variant={isBase ? "ghost" : "default"} size="xs-pill" />}
            aria-label={`Edits land on ${targetLabel(target, breakpoints)}`}
          >
            <MonitorIcon aria-hidden />
            {targetLabel(target, breakpoints)}
            <ChevronDownIcon aria-hidden />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuGroup>
              <MenuGroupLabel>Breakpoint</MenuGroupLabel>
              <MenuRadioGroup
                value={breakpointValue}
                onValueChange={(value) => {
                  const next = String(value);
                  selection.pinBreakpoint(
                    next === FOLLOW ? "follow" : next === BASE ? null : Number(next),
                  );
                }}
              >
                <MenuRadioItem value={FOLLOW}>
                  {`Follow the view (${targetLabel(followed, breakpoints)})`}
                </MenuRadioItem>
                <MenuRadioItem value={BASE}>Base</MenuRadioItem>
                {breakpoints.map((breakpoint) => (
                  <MenuRadioItem key={breakpoint.width} value={String(breakpoint.width)}>
                    {breakpoint.name === null
                      ? `${breakpoint.width}px`
                      : `${breakpoint.name} (${breakpoint.width}px and up)`}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuGroup>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>State</MenuGroupLabel>
              <MenuRadioGroup
                value={forcedState ?? NO_STATE}
                onValueChange={(value) =>
                  selection.forceState(
                    value === NO_STATE ? null : (String(value) as DesignStyleState),
                  )
                }
              >
                <MenuRadioItem value={NO_STATE}>None</MenuRadioItem>
                {DESIGN_STYLE_STATES.map((state) => (
                  <MenuRadioItem key={state} value={state}>
                    {`:${state}`}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuGroup>
          </MenuPopup>
        </Menu>
      </div>
      {props.targetApplies ? null : (
        <Text variant="caption" tone="muted">
          {`${targetLabel(target, breakpoints)} doesn't show at this width, so edits won't show here.`}
        </Text>
      )}
      {props.lock?.kind === "user" ? (
        <div className="flex items-center gap-1.5 px-1">
          <LockIcon aria-hidden className="size-3 text-muted-foreground" />
          <Text variant="caption" tone="muted">
            Locked. Unlock the frame to edit it.
          </Text>
        </div>
      ) : props.lock?.kind === "agent" ? (
        <div className="flex items-center gap-1.5 px-1">
          <StatusDot tone="agent" />
          <Text variant="caption" tone="muted" truncate>
            {props.lock.marker.note ?? "An agent is working on this frame."}
          </Text>
        </div>
      ) : null}
    </div>
  );
}
