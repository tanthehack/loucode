// A sample page for the dev-only showcase, read through the real frame file parser.
import type { DesignFrameId } from "@t3tools/contracts/designCanvas";
import { parseFrameFile } from "@t3tools/design-core/frameFile";
import type { PageFile } from "@t3tools/design-core/pageFile";
import * as Result from "effect/Result";

import type { DesignCanvasFrame } from "./DesignCanvas";

export const FIXTURE_TOKENS = {
  "--surface": "#ffffff",
  "--surface-sunken": "#f3f3f1",
  "--text": "#161616",
  "--text-muted": "#6b6b6b",
  "--accent": "#2846e0",
  "--accent-hover": "#1b33b5",
  "--radius": "14px",
} as const;

const WELCOME = `<style>
[data-id="root"] {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 100vh;
  padding: 56px 24px 32px;
  box-sizing: border-box;
  background: var(--surface);
  color: var(--text);
  font-family: system-ui, sans-serif;
}
[data-id="copy"] {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
[data-id="icon"] {
  width: 40px;
  height: 40px;
  color: var(--accent);
}
[data-id="title"] {
  margin: 0;
  font-size: 34px;
  line-height: 1.1;
  letter-spacing: -0.02em;
}
[data-id="lede"] {
  margin: 0;
  font-size: 16px;
  line-height: 1.5;
  color: var(--text-muted);
}
[data-id="cta"] {
  padding: 14px 20px;
  border: 0;
  border-radius: var(--radius);
  background: var(--accent);
  color: #fff;
  font: 600 16px/1 system-ui, sans-serif;
  &:hover {
    background: var(--accent-hover);
  }
}
</style>
<main data-id="root">
  <div data-id="copy">
    <svg data-id="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 12l5 5L20 6"/></svg>
    <h1 data-id="title">Plan your week</h1>
    <p data-id="lede">Three focused blocks a day. Everything else waits.</p>
  </div>
  <button data-id="cta" type="button">Start</button>
</main>
`;

const PRICING = `<style>
[data-id="root"] {
  padding: 32px;
  background: var(--surface-sunken);
  color: var(--text);
  font-family: system-ui, sans-serif;
}
[data-id="heading"] {
  margin: 0 0 20px;
  font-size: 24px;
}
[data-id="plans"] {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  @container (min-width: 600px) {
    grid-template-columns: repeat(3, 1fr);
  }
}
[data-id="free"] {
  padding: 20px;
  border-radius: var(--radius);
  background: var(--surface);
  &:hover {
    outline: 2px solid var(--accent);
  }
}
[data-id="pro"] {
  padding: 20px;
  border-radius: var(--radius);
  background: var(--accent);
  color: #fff;
}
[data-id="team"] {
  padding: 20px;
  border-radius: var(--radius);
  background: var(--surface);
  &:hover {
    outline: 2px solid var(--accent);
  }
}
.price { font-size: 28px; font-weight: 700; margin-top: 8px; }
</style>
<section data-id="root">
  <h2 data-id="heading">Pick a plan</h2>
  <div data-id="plans">
    <article data-id="free">Free<div data-id="free-price" class="price">$0</div></article>
    <article data-id="pro">Pro<div data-id="pro-price" class="price">$12</div></article>
    <article data-id="team">Team<div data-id="team-price" class="price">$30</div></article>
  </div>
</section>
`;

const STAT = `<style>
[data-id="root"] {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 24px;
  background: var(--surface);
  font-family: system-ui, sans-serif;
  color: var(--text);
}
[data-id="badge"] {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--surface-sunken);
  color: var(--accent);
}
[data-id="value"] {
  font-size: 32px;
  font-weight: 700;
}
[data-id="caption"] {
  font-size: 13px;
  color: var(--text-muted);
}
</style>
<div data-id="root">
  <div data-id="badge"><svg data-id="bolt" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg></div>
  <div data-id="text">
    <div data-id="value">18 h</div>
    <div data-id="caption">Focus time this week</div>
  </div>
</div>
`;

const parse = (source: string) => Result.getOrThrow(parseFrameFile(source)).doc;

export const FIXTURE_PAGE_ID = "showcase";

export const FIXTURE_PAGE: PageFile = {
  version: 1,
  name: "Showcase",
  frames: [
    { id: "welcome", name: "Welcome", x: 0, y: 0, width: 390, height: 844 },
    { id: "pricing", name: "Pricing", x: 470, y: 0, width: 760, height: "auto" },
    { id: "pricing-sm", name: "Pricing small", x: 470, y: 360, width: 390, height: "auto" },
    { id: "stat", name: "Stat", x: 940, y: 360, width: 320, height: 120 },
  ],
};

export const FIXTURE_FRAMES: ReadonlyMap<DesignFrameId, DesignCanvasFrame> = new Map([
  ["welcome", { doc: parse(WELCOME), revision: 1 }],
  ["pricing", { doc: parse(PRICING), revision: 1 }],
  ["pricing-sm", { doc: parse(PRICING), revision: 1 }],
  ["stat", { doc: parse(STAT), revision: 1 }],
]);
