import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { decodePageFile, encodePageFile } from "./pageFile.ts";

const PAGE_JSON = `{
  "version": 1,
  "name": "Onboarding",
  "frames": [
    {
      "id": "welcome",
      "name": "Welcome",
      "x": 0,
      "y": 0,
      "width": 390,
      "height": 844,
      "links": [
        {
          "nodeId": "cta",
          "trigger": "click",
          "action": {
            "type": "navigate",
            "frameId": "plan"
          },
          "transition": {
            "type": "push",
            "durationMs": 250
          }
        }
      ]
    },
    {
      "id": "plan",
      "name": "Plan",
      "x": 470,
      "y": 0,
      "width": 390,
      "height": "auto"
    }
  ]
}
`;

describe("page.json", () => {
  it("round-trips byte for byte", () => {
    expect(encodePageFile(Result.getOrThrow(decodePageFile(PAGE_JSON)))).toBe(PAGE_JSON);
  });

  it("writes keys in schema order whatever order they came in", () => {
    const page = Result.getOrThrow(decodePageFile('{"frames":[],"name":"Empty","version":1}'));
    expect(encodePageFile(page)).toBe(
      '{\n  "version": 1,\n  "name": "Empty",\n  "frames": []\n}\n',
    );
  });

  it.each([
    [
      "an unknown key, which a rewrite would lose",
      PAGE_JSON.replace('"name": "Onboarding"', '"name": "Onboarding", "zoom": 2'),
    ],
    ["a repeated frame id", PAGE_JSON.replace('"id": "plan"', '"id": "welcome"')],
    ["a frame id that isn't a file name", PAGE_JSON.replace('"id": "plan"', '"id": "Plan B"')],
  ])("refuses %s", (_name, text) => {
    expect(Result.isFailure(decodePageFile(text))).toBe(true);
  });
});
