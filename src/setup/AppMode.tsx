import { Suspense, lazy } from "react";

const FullApp = lazy(() => import("@/setup/FullApp"));

export function AppMode() {
  return (
    <Suspense fallback={<p role="status">Loading AfterStream…</p>}>
      <FullApp />
    </Suspense>
  );
}
