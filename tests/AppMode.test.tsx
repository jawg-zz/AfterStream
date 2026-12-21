import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { films } from "@/pages/openCinema/films";
import { AppMode } from "@/setup/AppMode";
import { conf } from "@/setup/config";

const { loadFullApp } = vi.hoisted(() => ({ loadFullApp: vi.fn() }));
vi.mock("@/setup/FullApp", () => {
  loadFullApp();
  return { default: () => <h1>Regular AfterStream</h1> };
});

describe("AfterStream app mode", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("__CONFIG__", {});
    window.history.replaceState(null, "", "/");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  async function renderApp(heading: string) {
    await act(async () => root.render(<AppMode />));
    await vi.waitFor(() => {
      expect(container.querySelector("h1")?.textContent).toBe(heading);
    });
  }

  async function clickLink(href: string) {
    const link = container.querySelector<HTMLAnchorElement>(
      `main a[href="${href}"]`,
    );
    if (!link) throw new Error(`Missing link: ${href}`);
    await act(async () => link.click());
  }

  async function search(value: string) {
    const input = container.querySelector<HTMLInputElement>(
      'input[type="search"]',
    );
    if (!input) throw new Error("Missing search field");
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    await act(async () => {
      setValue?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("does not initialize the full app and filters the limited catalog", async () => {
    vi.stubGlobal("__CONFIG__", { VITE_TMDB_READ_API_KEY: "	" });
    expect(conf().TMDB_READ_API_KEY).toBeNull();
    await renderApp("Open Cinema");
    expect(loadFullApp).not.toHaveBeenCalled();
    expect(container.querySelectorAll("article")).toHaveLength(3);
    await search("  BuCk  ");
    expect(container.querySelectorAll("article")).toHaveLength(1);
    expect(container.querySelector("h3")?.textContent).toBe("Big Buck Bunny");
    await search("2010 FANTASY");
    expect(container.querySelector("h3")?.textContent).toBe("Sintel");
    await search("not in the catalog");
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "No films match",
    );
    expect(container.querySelectorAll("article")).toHaveLength(0);
  });

  it("opens a movie and preserves search when returning to the catalog", async () => {
    await renderApp("Open Cinema");
    await search("sintel");
    await clickLink("#/open-cinema/sintel");
    expect(window.location.hash).toBe("#/open-cinema/sintel");
    expect(container.querySelector("h1")?.textContent).toBe("Sintel");
    await clickLink("#/");
    expect(container.querySelector("h3")?.textContent).toBe("Sintel");
    expect(container.querySelectorAll("article")).toHaveLength(1);
  });

  it("opens a deep link with native video, credits, and a playback error message", async () => {
    window.history.replaceState(null, "", "/#/open-cinema/elephants-dream");
    await renderApp("Elephants Dream");
    const film = films[1];
    const video = container.querySelector("video");
    expect(video?.src).toBe(film.videoUrl);
    expect(video?.controls).toBe(true);
    expect(video?.playsInline).toBe(true);
    expect(video?.autoplay).toBe(false);
    expect(
      container.querySelector(`a[href="${film.licenseUrl}"]`)?.textContent,
    ).toBe(film.license);
    expect(container.textContent).toContain(film.credit);
    act(() => video?.dispatchEvent(new Event("error")));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "could not load",
    );
  });

  it("offers a catalog link for an unknown film", async () => {
    window.history.replaceState(null, "", "/#/open-cinema/unknown");
    await renderApp("Film not found");
    await clickLink("#/");
    expect(container.querySelector("h1")?.textContent).toBe("Open Cinema");
  });

  it("uses the regular app with a configured runtime token", async () => {
    vi.stubGlobal("__CONFIG__", {
      VITE_TMDB_READ_API_KEY: " fake-test-token ",
    });
    expect(conf().TMDB_READ_API_KEY).toBe("fake-test-token");
    await renderApp("Regular AfterStream");
    expect(loadFullApp).toHaveBeenCalledOnce();
  });
});
