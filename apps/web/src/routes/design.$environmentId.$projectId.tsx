import { createFileRoute, redirect } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { validateDesignPlaceSearch } from "../design/canvas/checkout";

const DesignPlace = lazy(() => import("../design/canvas/DesignPlace"));

/** A checkout's design canvas (ADR 0034). The workspace stays mounted beneath it. */
export const Route = createFileRoute("/design/$environmentId/$projectId")({
  validateSearch: validateDesignPlaceSearch,
  beforeLoad: ({ context }) => {
    if (
      context.authGateState.status !== "authenticated" &&
      context.authGateState.status !== "hosted-static"
    ) {
      throw redirect({ to: "/pair", replace: true });
    }
  },
  component: DesignPlaceRoute,
});

function DesignPlaceRoute() {
  const params = Route.useParams();
  const search = Route.useSearch();
  return (
    <Suspense fallback={null}>
      <DesignPlace params={params} search={search} />
    </Suspense>
  );
}
