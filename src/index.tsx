import "@/setup/pwa";
import "core-js/stable";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { AppMode } from "@/setup/AppMode";

const container = document.getElementById("root");
const root = createRoot(container!);

root.render(
  <StrictMode>
    <AppMode />
  </StrictMode>,
);
