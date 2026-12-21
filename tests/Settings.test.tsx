import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import { BrowserRouter, HashRouter, Link } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsPage } from "@/pages/Settings";

vi.mock("@/backend/providers/providers", () => ({
  getAllProviders: () => ({ listSources: () => [] }),
  getProviders: () => ({ listSources: () => [], listEmbeds: () => [] }),
}));
vi.mock("@/pages/layouts/SubPageLayout", () => ({
  SubPageLayout: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/utils/tidb", () => ({}));

const future = { v7_startTransition: true, v7_relativeSplatPath: true };
const scrolledIds: string[] = [];
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__CONFIG__", {});
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value(this: Element) {
      scrolledIds.push(this.id);
    },
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  scrolledIds.length = 0;
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

async function renderSettings(url: string, Router = HashRouter) {
  window.history.replaceState(null, "", url);
  await act(async () => {
    root.render(
      <Router future={future}>
        <HelmetProvider>
          <Link to="/settings#source%2Dorder" id="source-link">
            Source order
          </Link>
          <Link to="/settings#%E0%A4%A" id="malformed-link">
            Malformed
          </Link>
          <Link to="/settings#/irrelevant" id="irrelevant-link">
            Irrelevant
          </Link>
          <Link to="/settings?category=settings-preferences" id="category-link">
            Preferences
          </Link>
          <SettingsPage />
        </HelmetProvider>
      </Router>,
    );
  });
}

async function followLink(id: string) {
  await act(async () =>
    container.querySelector<HTMLAnchorElement>(id)!.click(),
  );
}

describe("Settings deep links", () => {
  it("renders all settings when the outer hash is the route", async () => {
    await renderSettings("/#/settings");
    expect(container.querySelector("#settings-account")).not.toBeNull();
    expect(container.querySelector("#settings-preferences")).not.toBeNull();
    expect(scrolledIds).toEqual([]);
  });

  it("handles router navigation to section anchors and the existing category query", async () => {
    await renderSettings("/#/settings#settings-appearance");
    expect(container.querySelector("#settings-appearance")).not.toBeNull();
    expect(container.querySelector("#settings-account")).toBeNull();
    await vi.waitFor(() =>
      expect(scrolledIds).toEqual(["settings-appearance"]),
    );

    await followLink("#source-link");
    expect(container.querySelector("#source-order")).not.toBeNull();
    expect(container.querySelector("#settings-appearance")).toBeNull();
    expect(window.location.hash).toBe("#/settings#source%2Dorder");
    await vi.waitFor(() =>
      expect(scrolledIds).toEqual(["settings-appearance", "source-order"]),
    );

    await followLink("#category-link");
    expect(container.querySelector("#settings-account")).toBeNull();
    await vi.waitFor(() =>
      expect(scrolledIds).toEqual([
        "settings-appearance",
        "source-order",
        "settings-preferences",
      ]),
    );

    await followLink("#malformed-link");
    expect(container.querySelector("#settings-account")).not.toBeNull();
    await followLink("#irrelevant-link");
    expect(container.querySelector("#settings-appearance")).not.toBeNull();
  });

  it("preserves direct BrowserRouter section links", async () => {
    await renderSettings("/settings#settings-captions", BrowserRouter);
    expect(container.querySelector("#settings-captions")).not.toBeNull();
    expect(container.querySelector("#settings-account")).toBeNull();
    await vi.waitFor(() => expect(scrolledIds).toEqual(["settings-captions"]));
  });
});
