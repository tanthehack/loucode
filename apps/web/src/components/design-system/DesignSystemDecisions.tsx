import { ShieldCheckIcon, UserIcon } from "lucide-react";

import { Badge } from "../ui/badge";

type DecisionOwner = "you" | "maintainer";

interface Decision {
  readonly title: string;
  readonly now: string;
  readonly option: string;
  readonly owner: DecisionOwner;
}

/** Open design calls that don't block work. Each says what ships today and the alternative. */
const DECISIONS: ReadonlyArray<Decision> = [
  {
    title: "Focus ring gap",
    now: "The blue ring hugs the control's edge.",
    option:
      "Paper's 2px gap between control and ring. A lint rule forbids rings drawn outside a control because nearby layout can clip them, so this needs a T3 Code maintainer's OK.",
    owner: "maintainer",
  },
  {
    title: "Collapsed rail with running-agent circles",
    now: "The sidebar slides fully off-screen; there is no rail, so the solid agent circles aren't shown anywhere.",
    option: "Add a narrow rail when the sidebar collapses, with a solid circle per running agent.",
    owner: "you",
  },
  {
    title: "Panel tabs",
    now: "Text tabs. They close, drag and widen to show a breadcrumb, which segmented tabs can't do.",
    option: "Redesign panel tabs so they can be segmented and still close and drag.",
    owner: "you",
  },
  {
    title: "Pulsing status dots",
    now: "Working and terminal dots still pulse, as before (only when reduced motion is off).",
    option: "Make them still, which fits the no-constant-animation rule.",
    owner: "you",
  },
  {
    title: "Several amber marks during an approval",
    now: "The timeline line, the header pill and the docked approval all show amber.",
    option: "Keep amber only on the docked approval and make the other two neutral.",
    owner: "you",
  },
  {
    title: "Agent avatars",
    now: "A solid violet disc with the provider's logo in white, like the app's other agent marks.",
    option: "Paper's Avatar: a neutral disc with a violet logo.",
    owner: "you",
  },
  {
    title: "Placeholder colour",
    now: "Placeholder text is #999, the same as muted text.",
    option: "Use the faint tier (#737373) so placeholders read as empty.",
    owner: "you",
  },
  {
    title: "Plus menu items",
    now: "Add files or images, Skills and Commands.",
    option:
      "Add Connectors, Plugins, MCP tools and Capture the canvas once there is something behind them.",
    owner: "you",
  },
  {
    title: "Status colours in other themes",
    now: "Every theme shows working in violet and needs-you in amber.",
    option: "Keep the old status colours outside the loucode theme.",
    owner: "you",
  },
  {
    title: "Provider name on agent messages",
    now: "Messages show no byline; they don't record which provider wrote them.",
    option:
      "Record the provider on each message so a byline with its logo can show. This changes what the server sends to web, desktop and mobile.",
    owner: "maintainer",
  },
  {
    title: "Icons with no Solar match",
    now: "30 icons stay as the old icons (dashed on the icon mapping sheet).",
    option: "Draw Solar-style replacements for them and add them to the icon library.",
    owner: "you",
  },
  {
    title: "Mobile",
    now: "Mobile keeps its own theme and icons.",
    option:
      "Bring the loucode theme to mobile, which needs a light variant or single-appearance support and icon data shared with web.",
    owner: "you",
  },
];

function OwnerBadge({ owner }: { owner: DecisionOwner }) {
  return owner === "maintainer" ? (
    <Badge variant="secondary">
      <ShieldCheckIcon />
      Maintainer OK
    </Badge>
  ) : (
    <Badge variant="warning">
      <UserIcon />
      Your call
    </Badge>
  );
}

/** Non-blocking design decisions, so they can be answered here instead of in chat. */
export function DecisionsSection() {
  return (
    <section id="decisions" className="flex scroll-mt-6 flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-strong-foreground">Decisions</h2>
          <Badge size="count">{DECISIONS.length}</Badge>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Open calls that don't block work. Each one ships as "Now" until it's decided.
        </p>
      </div>
      <ol className="flex flex-col gap-2">
        {DECISIONS.map((decision) => (
          <li
            key={decision.title}
            className="grid gap-x-6 gap-y-2 rounded-card bg-card p-4 md:grid-cols-[14rem_1fr_1fr]"
          >
            <div className="flex flex-col items-start gap-2">
              <span className="text-sm font-medium text-strong-foreground">{decision.title}</span>
              <OwnerBadge owner={decision.owner} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-dim-foreground">Now</span>
              <p className="text-sm text-foreground">{decision.now}</p>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-dim-foreground">Option</span>
              <p className="text-sm text-muted-foreground">{decision.option}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
