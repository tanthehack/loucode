import { useAtomValue } from "@effect/atom-react";
import { useLocation, useRouter } from "@tanstack/react-router";

import { SidebarHeaderIconButton } from "../../components/sidebar/SidebarThreadHeader";
import { SidebarMenuItem, useSidebar } from "../../components/ui/sidebar";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { SolarIcon } from "../icons/SolarIcon";
import { isDesignPlacePath } from "./checkout";
import {
  openDesignPlaceForProject,
  openDesignPlaceForThread,
  toggleDesignPlace,
} from "./designPlaceNavigation";

/**
 * The sidebar footer's way into the Design place (ADR 0034): the open thread's checkout, else the
 * default project's own folder. Bold while the place is open (ADR 0032); then it leads back.
 */
export function SidebarDesignEntry() {
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();
  const { routeThreadRef, defaultProjectRef } = useHandleNewThread();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const onPlace = useLocation({ select: (location) => isDesignPlacePath(location.pathname) });
  if (!onPlace && routeThreadRef === null && defaultProjectRef === null) return null;

  const shortcut = shortcutLabelForCommand(keybindings, "design.toggle");
  const open = () => {
    if (isMobile) setOpenMobile(false);
    if (onPlace) toggleDesignPlace(router);
    else if (routeThreadRef !== null) openDesignPlaceForThread(router, routeThreadRef);
    else if (defaultProjectRef !== null) {
      openDesignPlaceForProject(router, {
        environmentId: defaultProjectRef.environmentId,
        id: defaultProjectRef.projectId,
      });
    }
  };

  return (
    <SidebarMenuItem className="shrink-0">
      <SidebarHeaderIconButton
        label="Design canvas"
        tooltip={shortcut ? `Design canvas (${shortcut})` : "Design canvas"}
        size="footer"
        aria-current={onPlace ? "page" : undefined}
        onClick={open}
      >
        <SolarIcon name="palette" variant={onPlace ? "bold" : "linear"} className="size-4" />
      </SidebarHeaderIconButton>
    </SidebarMenuItem>
  );
}
