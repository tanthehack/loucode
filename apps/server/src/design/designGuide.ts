import type { DesignToolError } from "@t3tools/contracts/designCanvas";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

// The pack config copies designGuide.md next to the bundle, so this resolves in src and dist.
const GUIDE_FILE = "designGuide.md";

/** The whole guide, or one `## topic` section of it. */
export const readDesignGuide = Effect.fn("DesignGuide.read")(function* (topic: string | undefined) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const markdown = yield* fs.readFileString(path.join(import.meta.dirname, GUIDE_FILE)).pipe(
    Effect.mapError((): DesignToolError => ({
      code: "not_found",
      message: "The design canvas guide is missing from this T3 Code build.",
    })),
  );
  if (topic === undefined) return { markdown };
  const sections = markdown.split(/^## /m).slice(1);
  const section = sections.find((candidate) => candidate.split("\n", 1)[0]!.trim() === topic);
  if (section !== undefined) return { markdown: `## ${section.trim()}\n` };
  const topics = sections.map((candidate) => candidate.split("\n", 1)[0]!.trim());
  return yield* Effect.fail<DesignToolError>({
    code: "not_found",
    message: `No guide topic "${topic}". Topics: ${topics.join(", ")}.`,
  });
});
