import { Suspense, lazy } from "react";

import OpenCinema from "@/pages/openCinema/OpenCinema";
import { conf } from "@/setup/config";

const FullApp = lazy(() => import("@/setup/FullApp"));

export function AppMode() {
  return (
    <Suspense fallback={<p role="status">Loading AfterStream…</p>}>
      {conf().TMDB_READ_API_KEY ? <FullApp /> : <OpenCinema />}
    </Suspense>
  );
}
