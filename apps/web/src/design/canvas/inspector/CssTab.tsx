// The CSS tab (ADR 0017): every block of the node's rule as editable text, the edit target
// highlighted and always listed. Typed text that doesn't parse is shown as an error and not
// applied. CSS the model keeps as written (`&::before`, `@supports`) is read-only.
import type { DesignStyleTarget } from "@t3tools/contracts/designCanvas";
import { targetLabel, type Breakpoint } from "@t3tools/design-core/breakpoints";
import type { CssTabView } from "@t3tools/design-core/inspector";
import type { Declaration } from "@t3tools/design-core/model";
import * as Result from "effect/Result";
import { useState } from "react";

import { Text } from "../../../components/ui/text";
import { Textarea } from "../../../components/ui/textarea";
import { formatDeclarations, parseDeclarations } from "../editing/selectionEdits";

export function CssTab(props: {
  readonly css: CssTabView;
  readonly breakpoints: ReadonlyArray<Breakpoint>;
  readonly disabled: boolean;
  readonly onReplace: (target: DesignStyleTarget, declarations: ReadonlyArray<Declaration>) => void;
}) {
  return (
    <div className="flex flex-col gap-3 p-2">
      {props.css.blocks.map((block) => {
        const text = formatDeclarations(block.declarations);
        const label = targetLabel(block.target, props.breakpoints);
        return (
          <CssBlock
            // A new value from the file resets what's shown.
            key={`${label}\u0000${text}`}
            label={label}
            isTarget={block.isTarget}
            text={text}
            disabled={props.disabled}
            onCommit={(declarations) => props.onReplace(block.target, declarations)}
          />
        );
      })}
      {props.css.kept.length > 0 ? (
        <section className="flex flex-col gap-1">
          <Text variant="meta" tone="muted">
            Kept as written
          </Text>
          <pre className="font-mono text-caption whitespace-pre-wrap text-dim-foreground">
            {props.css.kept.join("\n")}
          </pre>
        </section>
      ) : null}
    </div>
  );
}

function CssBlock(props: {
  readonly label: string;
  readonly isTarget: boolean;
  readonly text: string;
  readonly disabled: boolean;
  readonly onCommit: (declarations: ReadonlyArray<Declaration>) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const commit = (typed: string) => {
    if (typed.trim() === props.text.trim()) return setError(null);
    const parsed = parseDeclarations(typed);
    if (Result.isFailure(parsed)) return setError(parsed.failure);
    setError(null);
    props.onCommit(parsed.success);
  };
  return (
    <section className="flex flex-col gap-1">
      <Text variant="meta" tone={props.isTarget ? "strong" : "muted"} emphasis={props.isTarget}>
        {props.isTarget ? `${props.label} (edits land here)` : props.label}
      </Text>
      <div className="font-mono">
        <Textarea
          size="sm"
          aria-label={`CSS for ${props.label}`}
          aria-invalid={error !== null}
          defaultValue={props.text}
          disabled={props.disabled}
          spellCheck={false}
          placeholder="property: value;"
          onBlur={(event) => commit(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              commit(event.currentTarget.value);
            }
          }}
        />
      </div>
      {error ? (
        <Text variant="caption" tone="destructive">
          {error}
        </Text>
      ) : null}
    </section>
  );
}
