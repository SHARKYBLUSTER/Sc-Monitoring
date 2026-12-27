import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../services/defaults";
import { makeSnapshot } from "../test-utils/snapshot";
import { useMonitoring } from "./useMonitoring";

const mocks = vi.hoisted(() => ({
  getSnapshot: vi.fn(),
  getSettings: vi.fn(),
}));

vi.mock("../services/api", () => ({
  api: {
    getSnapshot: mocks.getSnapshot,
    getSettings: mocks.getSettings,
  },
  errorMessage: (cause: unknown) => cause instanceof Error ? cause.message : String(cause),
}));

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("useMonitoring", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    mocks.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, polling_hz: 2 });
    mocks.getSnapshot.mockImplementation(() => Promise.resolve(makeSnapshot({
      snapshot_created_unix_ms: Date.now(),
      last_progress_unix_ms: 900,
    })));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("conserve le contexte backend après une erreur IPC et récupère au poll suivant", async () => {
    mocks.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, polling_hz: 5 });
    mocks.getSnapshot.mockReset();
    mocks.getSnapshot
      .mockResolvedValueOnce(makeSnapshot({ last_progress_unix_ms: 900 }))
      .mockRejectedValueOnce(new Error("IPC down"))
      .mockImplementation(() => Promise.resolve(makeSnapshot({
        snapshot_created_unix_ms: Date.now(),
        last_progress_unix_ms: Date.now(),
      })));
    const { result } = renderHook(() => useMonitoring());
    await advance(0);
    expect(result.current.snapshot?.context.kind).toBe("COMBAT");

    await advance(200);
    expect(result.current.pollingError).toBe("IPC down");
    expect(result.current.snapshot?.connection).toBe("CONNECTED");
    expect(result.current.snapshot?.connection_detail).toBe("UI_POLL_ERROR");
    expect(result.current.snapshot?.context.kind).toBe("COMBAT");
    expect(result.current.snapshot?.frame_sequence).toBe(1);
    expect(result.current.snapshot?.freshness).toBe("STALE");

    await advance(200);
    expect(result.current.pollingError).toBeNull();
    expect(result.current.snapshot?.freshness).toBe("FRESH");
  });

  it("passe à STALE entre deux polls à 2 Hz grâce au minuteur de progression", async () => {
    const { result } = renderHook(() => useMonitoring());
    await advance(0);
    await advance(4_500);
    expect(result.current.snapshot?.freshness).toBe("FRESH");
    const callsBeforeDeadline = mocks.getSnapshot.mock.calls.length;

    await advance(400);
    expect(Date.now()).toBe(5_900);
    expect(result.current.snapshot?.freshness).toBe("STALE");
    expect(mocks.getSnapshot.mock.calls.length).toBe(callsBeforeDeadline);
  });

  it("laisse le snapshot absent si le premier poll échoue", async () => {
    mocks.getSnapshot.mockReset();
    mocks.getSnapshot.mockRejectedValue(new Error("IPC unavailable"));
    const { result } = renderHook(() => useMonitoring());
    await advance(0);
    expect(result.current.snapshot).toBeNull();
    expect(result.current.pollingError).toBe("IPC unavailable");
  });

  it("conserve une erreur de réglages jusqu’à un retry explicite", async () => {
    mocks.getSettings.mockReset();
    mocks.getSettings
      .mockRejectedValueOnce(new Error("Settings down"))
      .mockResolvedValue({ ...DEFAULT_SETTINGS, polling_hz: 5 });
    const { result } = renderHook(() => useMonitoring());
    await advance(0);
    expect(result.current.settingsError).toBe("Settings down");
    expect(result.current.settings).toBeNull();

    await advance(200);
    expect(result.current.pollingError).toBeNull();
    expect(result.current.settingsError).toBe("Settings down");

    await act(async () => {
      await result.current.reloadSettings();
    });
    expect(result.current.settingsError).toBeNull();
    expect(result.current.settings?.polling_hz).toBe(5);
  });

  it("relance immédiatement le snapshot avec retrySnapshot", async () => {
    mocks.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, polling_hz: 5 });
    mocks.getSnapshot.mockReset();
    mocks.getSnapshot
      .mockRejectedValueOnce(new Error("First poll failed"))
      .mockResolvedValue(makeSnapshot());
    const { result } = renderHook(() => useMonitoring());
    await advance(0);
    expect(result.current.snapshot).toBeNull();
    expect(result.current.pollingError).toBe("First poll failed");

    await act(async () => {
      result.current.retrySnapshot();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.snapshot).not.toBeNull();
    expect(result.current.pollingError).toBeNull();
  });
});
