import { PaperclipIcon, PlusIcon, TerminalIcon, ZapIcon } from "lucide-react";
import { useRef } from "react";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useComposerMenuProps } from "./composerEventScope";

/** The composer's plus button: attachments plus the prompt's own skill and command menus. */
export function ComposerToolsMenu(props: {
  /** Null when this composer takes no files, such as a choice-only question. */
  readonly addComposerAttachments: ((files: File[]) => Promise<boolean>) | null;
  readonly focusComposer: () => void;
  /** Types a trigger character at the cursor, which opens that trigger's searchable menu. */
  readonly insertTrigger: ((trigger: "$" | "/") => void) | null;
}) {
  const { addComposerAttachments, focusComposer, insertTrigger } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  // The editor takes focus back only after the menu has finished handing it over.
  const pendingTriggerRef = useRef<"$" | "/" | null>(null);
  const composerMenuProps = useComposerMenuProps();
  if (!addComposerAttachments && !insertTrigger) return null;

  return (
    <>
      {addComposerAttachments ? (
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            // Inserting a chip refocuses the editor after the draft renders.
            void addComposerAttachments(files).then((inserted) => {
              if (!inserted) focusComposer();
            });
          }}
        />
      ) : null}
      <Menu
        onOpenChangeComplete={(open) => {
          if (open) return;
          const trigger = pendingTriggerRef.current;
          pendingTriggerRef.current = null;
          if (trigger) insertTrigger?.(trigger);
        }}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Add files and tools"
                    data-composer-tools-trigger
                    onPointerDown={(event) => event.preventDefault()}
                  />
                }
              />
            }
          >
            <PlusIcon />
          </TooltipTrigger>
          <TooltipPopup side="top">Add files and tools</TooltipPopup>
        </Tooltip>
        <MenuPopup align="start" side="top" {...composerMenuProps}>
          {addComposerAttachments ? (
            <MenuItem onClick={() => inputRef.current?.click()}>
              <PaperclipIcon />
              Add files or images
            </MenuItem>
          ) : null}
          {addComposerAttachments && insertTrigger ? <MenuSeparator /> : null}
          {insertTrigger ? (
            <>
              <MenuItem
                onClick={() => {
                  pendingTriggerRef.current = "$";
                }}
              >
                <ZapIcon />
                Skills
              </MenuItem>
              <MenuItem
                onClick={() => {
                  pendingTriggerRef.current = "/";
                }}
              >
                <TerminalIcon />
                Commands
              </MenuItem>
            </>
          ) : null}
        </MenuPopup>
      </Menu>
    </>
  );
}
