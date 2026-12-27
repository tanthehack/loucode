// design_list_tokens' answer: the parsed theme as collections of tokens with their values per
// mode. Capped so a large theme (loucode's has 556 tokens) doesn't flood an agent's context.
import type { DesignThemeFileSnapshot } from "@t3tools/contracts";
import type {
  DesignListTokensInput,
  DesignListTokensResult,
  DesignTokenSummary,
} from "@t3tools/contracts/designCanvas";
import { themeCollections } from "@t3tools/design-core/collections";
import type { CollectionOverride } from "@t3tools/design-core/designFile";
import { themeTokenType, type Theme } from "@t3tools/design-core/theme";

const TOKEN_LIMIT = 200;
const ISSUE_LIMIT = 50;

export function tokenList(
  theme: Theme,
  input: DesignListTokensInput,
  context: {
    readonly revision: number;
    readonly files: ReadonlyArray<DesignThemeFileSnapshot>;
    readonly overrides: ReadonlyArray<CollectionOverride>;
  },
): DesignListTokensResult {
  const query = input.query?.toLowerCase();
  let remaining = TOKEN_LIMIT;
  let truncated = false;
  const collections: Array<DesignListTokensResult["collections"][number]> = [];
  for (const collection of themeCollections(theme, context.overrides)) {
    if (input.collection !== undefined && collection.id !== input.collection) continue;
    const tokens: DesignTokenSummary[] = [];
    for (const name of collection.tokens) {
      if (query !== undefined && !name.toLowerCase().includes(query)) continue;
      const type = themeTokenType(theme, name);
      if (input.type !== undefined && type !== input.type) continue;
      if (remaining === 0) {
        truncated = true;
        break;
      }
      remaining -= 1;
      const token = theme.tokens.get(name)!;
      const values: Record<string, string> = {};
      for (const [mode, declaration] of token.values) values[mode ?? "base"] = declaration.value;
      const base = token.values.get(null) ?? token.declarations[0];
      const readOnly = base !== undefined && theme.blocks[base.block]!.readOnly;
      tokens.push({ name, type, values, ...(readOnly ? { readOnly: true } : {}) });
    }
    if (tokens.length > 0) collections.push({ id: collection.id, name: collection.name, tokens });
  }
  if (theme.issues.length > ISSUE_LIMIT) truncated = true;
  return {
    revision: context.revision,
    files: context.files.map((file) => ({ path: file.path, readOnly: file.origin === "package" })),
    modeGroups: theme.groups.map((group) => ({
      group: group.key,
      modes: group.modes.map((mode) => mode.key),
    })),
    collections,
    issues: theme.issues.slice(0, ISSUE_LIMIT),
    ...(truncated ? { truncated: true } : {}),
  };
}
