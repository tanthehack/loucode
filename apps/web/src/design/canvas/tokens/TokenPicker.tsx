import { useState, type ReactElement, type ReactNode } from "react";

import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "../../../components/ui/combobox";

/** Enough to scan; typing narrows the rest. */
const SHOWN_LIMIT = 200;

/** Picks a token by name from `candidates` (already narrowed to the matching type). */
export function TokenPicker(props: {
  readonly candidates: ReadonlyArray<string>;
  readonly value: string | null;
  readonly label: string;
  readonly trigger: ReactElement;
  readonly children?: ReactNode;
  readonly onPick: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const filtered = (
    needle === ""
      ? props.candidates
      : props.candidates.filter((name) => name.toLowerCase().includes(needle))
  ).slice(0, SHOWN_LIMIT);
  return (
    <Combobox
      items={props.candidates}
      filteredItems={filtered}
      value={props.value}
      onOpenChange={(open) => {
        if (!open) setQuery("");
      }}
      onValueChange={(next) => {
        if (typeof next === "string" && next !== props.value) props.onPick(next);
      }}
    >
      <ComboboxTrigger render={props.trigger} aria-label={props.label}>
        {props.children}
      </ComboboxTrigger>
      <ComboboxPopup align="start" className="w-72 min-w-0 overflow-hidden">
        <ComboboxSearchInput
          placeholder="Search tokens..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ComboboxEmpty>No matching tokens.</ComboboxEmpty>
        <ComboboxList className="max-h-64 min-w-0 overflow-x-hidden">
          {filtered.map((name) => (
            <ComboboxItem key={name} value={name} className="w-full min-w-0">
              <span className="block min-w-0 truncate font-mono">{name}</span>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}
