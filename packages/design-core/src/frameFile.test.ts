import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { parseFrameFile, parseHtmlFragment, serializeFrameFile } from "./frameFile.ts";
import { findElement, tokenRefs } from "./model.ts";

const parse = (source: string) => Result.getOrThrow(parseFrameFile(source));

const PLAIN_LAYOUT = `<style>
[data-id="root"] {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px;
}
[data-id="title"] {
  font-size: 32px;
  line-height: 1.2;
}
</style>
<main data-id="root">
  <h1 data-id="title">Plan your week</h1>
  <img data-id="hero" src="assets/hero.png" alt>
</main>
`;

const STATES_AND_BREAKPOINTS = `<style>
[data-id="cta"] {
  padding: 8px 16px;
  background: var(--accent);
  &:hover {
    background: var(--accent-hover);
  }
  &:focus-visible {
    outline: 2px solid var(--focus);
  }
  @container (min-width: 768px) {
    padding: 12px 24px;
    &:hover {
      transform: translateY(-1px);
    }
  }
  @container (min-width: 1024px) {
    font-size: 18px;
  }
}
</style>
<button data-id="cta" type="button">Start</button>
`;

const TOKENS = `<style>
[data-id="card"] {
  background: var(--surface);
  color: var(--text, #111);
  border-radius: var(--radius-lg);
  box-shadow: 0 1px 2px var(--shadow-color), 0 0 0 1px var(--border);
}
</style>
<div data-id="card"></div>
`;

const TEXT = `<style>
</style>
<p data-id="copy">Fish &amp; chips&nbsp;for &lt;two&gt;<br data-id="br">and <strong data-id="em">"one"</strong> more</p>
`;

describe("frame file round trip", () => {
  it.each([
    ["plain layout", PLAIN_LAYOUT],
    ["nested :hover and @container", STATES_AND_BREAKPOINTS],
    ["token vars", TOKENS],
    ["text content", TEXT],
  ])("writes %s back byte for byte with no issues", (_name, source) => {
    const { doc, issues, canRewrite } = parse(source);
    expect(issues).toEqual([]);
    expect(canRewrite).toBe(true);
    expect(serializeFrameFile(doc)).toBe(source);
  });

  it("models states and breakpoints as blocks, state inside breakpoint included", () => {
    const { doc } = parse(STATES_AND_BREAKPOINTS);
    expect(doc.root.style.blocks.map((block) => [block.breakpoint, block.state])).toEqual([
      [null, null],
      [null, "hover"],
      [null, "focus-visible"],
      [768, null],
      [768, "hover"],
      [1024, null],
    ]);
    expect(doc.root.style.raw).toEqual([]);
  });

  it("keeps whitespace, text and entities as written", () => {
    const { doc } = parse(TEXT);
    expect(
      doc.root.children.map((child) => (child.kind === "text" ? child.value : child.kind)),
    ).toEqual(["Fish & chips\u00a0for <two>", "element", "and ", "element", " more"]);
    const layout = parse(PLAIN_LAYOUT).doc.root;
    expect(layout.children[0]).toEqual({ kind: "text", value: "\n  " });
    expect(findElement(layout, "hero")?.attributes).toEqual({ src: "assets/hero.png", alt: "" });
  });

  it("leaves token references in values for the renderer to namespace", () => {
    const { doc } = parse(TOKENS);
    const values = doc.root.style.blocks[0]!.declarations.map((declaration) => declaration.value);
    expect(values.flatMap(tokenRefs)).toEqual([
      "--surface",
      "--text",
      "--radius-lg",
      "--shadow-color",
      "--border",
    ]);
  });
});

describe("svg", () => {
  const ICON = `<style>
[data-id="icon"] {
  width: 16px;
  color: var(--text);
}
</style>
<button data-id="root"><svg data-id="icon" viewBox="0 0 24 24" fill="none">
  <path d="M5 12h14" stroke="currentColor" stroke-width="2"/>
  <circle cx="12" cy="12" r="3" style="fill: red"/>
</svg></button>
`;

  it("is one node, its contents kept as written without ids", () => {
    const { doc, issues } = parse(ICON);
    expect(issues).toEqual([]);
    expect(serializeFrameFile(doc)).toBe(ICON);
    const icon = findElement(doc.root, "icon")!;
    expect(icon.children).toEqual([]);
    expect(icon.markup).toContain('<path d="M5 12h14" stroke="currentColor" stroke-width="2"/>');
  });

  it("keeps ids inside it as written without making them nodes", () => {
    const source = `<style>
[data-id="dot"] {
  fill: red;
}
</style>
<div data-id="root"><svg data-id="icon" viewBox="0 0 24 24"><linearGradient data-id="g"></linearGradient><use data-id="dot" xlink:href="#a"/><path data-id="dot"/></svg><i></i></div>
`;
    const { doc, issues } = parse(source);
    expect(findElement(doc.root, "dot")).toBeUndefined();
    expect(issues.map((entry) => [entry.kind, entry.code, entry.nodeId])).toEqual([
      ["kept", "orphan-style", undefined],
      ["normalised", "assigned-id", "n1"],
    ]);
    expect(serializeFrameFile(doc)).toBe(source.replace("<i>", '<i data-id="n1">'));
  });
});

describe("constructs the model doesn't hold", () => {
  const UNSUPPORTED = `<style>
/* brand header */
[data-id="root"] {
  color: var(--text);
  &::before {
    content: "→";
  }
  &:focus-within {
    outline: 1px solid red;
  }
  @container (width > 400px) {
    gap: 8px;
  }
  @supports (display: grid) {
    display: grid;
  }
  /* keep me */
}
[data-id="ghost"] {
  color: blue;
}
@keyframes pulse {
  from { opacity: 0.5; }
  to { opacity: 1; }
}
.legacy p { margin: 0; }
</style>
<div data-id="root"><script data-id="s">console.log(1)</script></div>
`;

  it("keeps every one verbatim and says so", () => {
    const { doc, issues } = parse(UNSUPPORTED);
    expect(doc.root.style.blocks).toEqual([
      {
        breakpoint: null,
        state: null,
        declarations: [{ property: "color", value: "var(--text)" }],
      },
    ]);
    expect(doc.root.style.raw).toEqual([
      '&::before {\n    content: "→";\n  }',
      "&:focus-within {\n    outline: 1px solid red;\n  }",
      "@container (width > 400px) {\n    gap: 8px;\n  }",
      "@supports (display: grid) {\n    display: grid;\n  }",
      "/* keep me */",
    ]);
    expect(doc.raw).toEqual([
      "/* brand header */",
      '[data-id="ghost"] {\n  color: blue;\n}',
      "@keyframes pulse {\n  from { opacity: 0.5; }\n  to { opacity: 1; }\n}",
      ".legacy p { margin: 0; }",
    ]);
    expect(issues.every((entry) => entry.kind === "kept")).toBe(true);
    expect(issues.map((entry) => entry.code).toSorted()).toEqual(
      [
        "css-comment",
        "css-comment",
        "orphan-style",
        "script",
        "unsupported-css",
        "unsupported-css",
        "unsupported-css",
        "unsupported-css",
        "unsupported-css",
        "unsupported-css",
      ].toSorted(),
    );
  });

  it("writes them back and reads the same model again", () => {
    const first = parse(UNSUPPORTED).doc;
    const written = serializeFrameFile(first);
    for (const raw of [...first.root.style.raw, ...first.raw]) expect(written).toContain(raw);
    expect(written).toContain("console.log(1)");
    const second = parse(written).doc;
    expect(second).toEqual(first);
    expect(serializeFrameFile(second)).toBe(written);
  });

  it("reports what a rewrite would lose instead of losing it quietly", () => {
    const { issues, canRewrite } = parse(`<!-- frame: home -->
<html lang="en"><body class="x"><style></style><div data-id="root"></div>stray text</body></html>`);
    expect(canRewrite).toBe(false);
    expect(issues.filter((entry) => entry.kind === "dropped").map((entry) => entry.code)).toEqual([
      "document-wrapper",
      "top-level-content",
      "top-level-content",
    ]);
  });

  it("refuses files without exactly one root element", () => {
    const none = parseFrameFile("<style></style>");
    const two = parseFrameFile('<div data-id="a"></div><section data-id="b"></section>');
    expect(Result.isFailure(none) && none.failure.reason).toBe("no-root-element");
    expect(Result.isFailure(two) && two.failure.message).toBe(
      "A frame file holds one <style> block and one root element; found <div>, <section>.",
    );
  });
});

describe("normalising agent-written files", () => {
  const LOOSE = `<style>
[data-id=root] { display: flex; }
[data-id='root'] { gap: 4px; }
[data-id="dup"] { color: red; }
[data-id="root"] {
  @media (min-width: 640px) { gap: 8px; }
  padding: 0;
}
</style>
<div data-id="root" style="background: var(--surface); color: red">
  <span data-id="dup">a</span><span data-id="dup">b</span><p>no id</p><i data-id="bad id"></i>
</div>`;

  it("rewrites to the canonical form without changing what renders", () => {
    const { doc, issues } = parse(LOOSE);
    expect(issues.every((entry) => entry.kind === "normalised")).toBe(true);
    expect(new Set(issues.map((entry) => entry.code))).toEqual(
      new Set([
        "merged-rules",
        "media-to-container",
        "declaration-order",
        "inline-style-moved",
        "duplicate-id",
        "assigned-id",
        "invalid-id",
      ]),
    );
    expect(serializeFrameFile(doc)).toBe(`<style>
[data-id="root"] {
  display: flex;
  gap: 4px;
  padding: 0;
  background: var(--surface);
  color: red;
  @container (min-width: 640px) {
    gap: 8px;
  }
}
[data-id="dup"] {
  color: red;
}
[data-id="n1"] {
  color: red;
}
</style>
<div data-id="root">
  <span data-id="dup">a</span><span data-id="n1">b</span><p data-id="n2">no id</p><i data-id="n3"></i>
</div>
`);
  });

  it("is stable after one pass", () => {
    const once = serializeFrameFile(parse(LOOSE).doc);
    const { doc, issues } = parse(once);
    expect(issues).toEqual([]);
    expect(serializeFrameFile(doc)).toBe(once);
  });
});

describe("parseHtmlFragment", () => {
  it("attaches styles, moves inline styles and avoids ids the frame already uses", () => {
    const { nodes, issues } = parseHtmlFragment(
      `
<style>[data-id="title"] { font-weight: 600; &:hover { color: var(--accent); } }</style>
<h2 data-id="title" style="margin: 0">Hi</h2>
<p data-id="fresh">there</p>
`,
      { takenIds: new Set(["title"]) },
    );
    expect(nodes.map((node) => (node.kind === "element" ? node.id : node.kind))).toEqual([
      "n1",
      "text",
      "fresh",
    ]);
    expect(nodes[0]?.kind === "element" && nodes[0].style.blocks).toEqual([
      {
        breakpoint: null,
        state: null,
        declarations: [
          { property: "font-weight", value: "600" },
          { property: "margin", value: "0" },
        ],
      },
      {
        breakpoint: null,
        state: "hover",
        declarations: [{ property: "color", value: "var(--accent)" }],
      },
    ]);
    expect(issues.map((entry) => entry.code)).toEqual(["duplicate-id", "inline-style-moved"]);
  });

  it("reports CSS it can't attach as dropped", () => {
    const { issues } = parseHtmlFragment(
      '<style>[data-id="existing"] { color: red; } body { margin: 0; }</style><b data-id="x">x</b>',
      { takenIds: new Set(["existing"]) },
    );
    expect(issues.map((entry) => [entry.kind, entry.code])).toEqual([
      ["dropped", "unsupported-css"],
      ["dropped", "unsupported-css"],
    ]);
  });
});
