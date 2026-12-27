import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { DEFAULT_SETTINGS } from "./services/defaults";
import { makeContext, makeSnapshot } from "./test-utils/snapshot";

const mocks = vi.hoisted(() => ({
  getSnapshot: vi.fn(),
  getSettings: vi.fn(),
  toggleFullscreen: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  quit: vi.fn(),
}));

vi.mock("./services/api", () => ({
  api: {
    getSnapshot: mocks.getSnapshot,
    getSettings: mocks.getSettings,
    toggleFullscreen: mocks.toggleFullscreen,
    connect: mocks.connect,
    disconnect: mocks.disconnect,
    quit: mocks.quit,
  },
  errorMessage: (cause: unknown) => cause instanceof Error ? cause.message : String(cause),
  isMock: false,
  onViewRequested: () => Promise.resolve(() => undefined),
  onVoiceCapturing: () => Promise.resolve(() => undefined),
  onVoiceResult: () => Promise.resolve(() => undefined),
}));

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("comportement de App", () => {
  beforeEach(() => {
    vi.useRealTimers();
    mocks.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, polling_hz: 10 });
    mocks.getSnapshot.mockImplementation(() => Promise.resolve(makeSnapshot({
      snapshot_created_unix_ms: Date.now(),
      last_progress_unix_ms: Date.now(),
    })));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("n’efface pas une erreur d’action lorsqu’un poll réussit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    mocks.toggleFullscreen.mockRejectedValue(new Error("Fullscreen refused"));
    render(<App />);
    await advance(0);
    expect(document.querySelector('[data-view="combat"]')).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu principal" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Basculer le plein écran" }));
    await advance(0);
    expect(screen.getByText("Fullscreen refused")).toBeTruthy();
    const callsAfterError = mocks.getSnapshot.mock.calls.length;

    await advance(350);
    expect(mocks.getSnapshot.mock.calls.length).toBeGreaterThan(callsAfterError + 1);
    expect(screen.getByText("Fullscreen refused")).toBeTruthy();
  });

  it("affiche le bandeau et grise le header et le workspace en STALE", async () => {
    mocks.getSnapshot.mockImplementation(() => Promise.resolve(makeSnapshot({
      freshness: "STALE",
      last_progress_unix_ms: Date.now() - 6_000,
    })));
    render(<App />);

    await screen.findByText(/Données obsolètes : aucune progression/);
    expect(document.querySelector(".app-header")?.getAttribute("data-stale")).toBe("true");
    expect(document.querySelector(".app-body")?.getAttribute("data-stale")).toBe("true");
    expect(document.querySelector(".app-footer")?.getAttribute("data-stale")).toBe("true");
    expect(document.querySelector('[data-view="combat"]')).not.toBeNull();
  });

  it("grise aussi une vue de monitoring en UNKNOWN hors connexion", async () => {
    mocks.getSnapshot.mockImplementation(() => Promise.resolve(makeSnapshot({
      connection: "OFFLINE",
      freshness: "UNKNOWN",
      frame_sequence: null,
      last_progress_unix_ms: null,
    })));
    render(<App />);

    await screen.findByText(/Fraîcheur des données inconnue/);
    expect(document.querySelector(".app-header")?.getAttribute("data-stale")).toBe("true");
    expect(document.querySelector(".app-body")?.getAttribute("data-stale")).toBe("true");
    expect(document.querySelector(".app-footer")?.getAttribute("data-stale")).toBe("true");
    expect(document.querySelector('[data-view="combat"]')).not.toBeNull();
  });

  it("laisse la vue Connexion lisible et non grisée en STALE", async () => {
    mocks.getSnapshot.mockImplementation(() => Promise.resolve(makeSnapshot({
      freshness: "STALE",
      last_progress_unix_ms: Date.now() - 6_000,
      context: makeContext({ kind: "UNKNOWN", raw_kind: "UNKNOWN", locomotion: null }),
    })));
    render(<App />);

    await screen.findByText("Centre de connexion");
    expect(screen.queryByText(/Données obsolètes : aucune progression/)).toBeNull();
    expect(document.querySelector(".app-header")?.getAttribute("data-stale")).toBeNull();
    expect(document.querySelector(".app-body")?.getAttribute("data-stale")).toBeNull();
    expect(document.querySelector(".app-footer")?.getAttribute("data-stale")).toBeNull();
  });

  it("relance le snapshot depuis l’écran de chargement", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    mocks.getSnapshot.mockReset();
    mocks.getSnapshot
      .mockRejectedValueOnce(new Error("IPC unavailable"))
      .mockResolvedValue(makeSnapshot());
    mocks.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, polling_hz: 5 });
    render(<App />);
    await advance(0);
    expect(screen.getByText("Initialisation de la liaison locale")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await advance(0);
    expect(document.querySelector('[data-view="combat"]')).not.toBeNull();
  });

  it("conserve une erreur de réglages jusqu’au retry dédié", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    mocks.getSettings.mockReset();
    mocks.getSettings
      .mockRejectedValueOnce(new Error("Settings down"))
      .mockResolvedValue({ ...DEFAULT_SETTINGS, polling_hz: 10 });
    render(<App />);
    await advance(0);
    expect(screen.getByText("Settings down")).toBeTruthy();

    await advance(350);
    expect(screen.getByText("Settings down")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await advance(0);
    expect(screen.queryByText("Settings down")).toBeNull();
  });
});
