import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceResultPayload } from "../types";
import { VoiceOverlay } from "./VoiceOverlay";

const handlers = vi.hoisted(() => ({
  capturing: null as null | ((value: boolean) => void),
  result: null as null | ((payload: VoiceResultPayload) => void),
}));

vi.mock("../services/api", () => ({
  onVoiceCapturing: (handler: (value: boolean) => void) => {
    handlers.capturing = handler;
    return Promise.resolve(() => undefined);
  },
  onVoiceResult: (handler: (payload: VoiceResultPayload) => void) => {
    handlers.result = handler;
    return Promise.resolve(() => undefined);
  },
}));

afterEach(cleanup);

describe("VoiceOverlay — retour vocal global centré", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    handlers.capturing = null;
    handlers.result = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("n'affiche rien sans événement vocal", () => {
    const { container } = render(<VoiceOverlay timeoutSeconds={5} />);
    expect(container.querySelector(".voice-overlay")).toBeNull();
  });

  it("affiche l'écoute dès le début de la commande puis le résultat", async () => {
    render(<VoiceOverlay timeoutSeconds={5} />);
    await act(async () => {
      handlers.capturing?.(true);
    });
    expect(screen.getByText("Écoute en cours…")).toBeDefined();

    await act(async () => {
      handlers.result?.({ ok: true, text: "passe en vue combat", command: "Vue « Combat »" });
    });
    expect(screen.queryByText("Écoute en cours…")).toBeNull();
    expect(screen.getByText("Transcription : passe en vue combat")).toBeDefined();
    expect(screen.getByText("Commande : Vue « Combat »")).toBeDefined();
  });

  it("efface le résultat après le délai configuré", async () => {
    render(<VoiceOverlay timeoutSeconds={5} />);
    await act(async () => {
      handlers.result?.({ ok: true, text: "allume les lumières", command: null });
    });
    expect(screen.getByText("Transcription : allume les lumières")).toBeDefined();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(screen.queryByText("Transcription : allume les lumières")).toBeNull();
  });

  it("garde le résultat persistant quand le délai est 0", async () => {
    render(<VoiceOverlay timeoutSeconds={0} />);
    await act(async () => {
      handlers.result?.({ ok: false, text: "échec micro", command: null });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(screen.getByText("Échec : échec micro")).toBeDefined();
  });

  it("efface le résultat précédent quand une nouvelle écoute commence", async () => {
    render(<VoiceOverlay timeoutSeconds={0} />);
    await act(async () => {
      handlers.result?.({ ok: true, text: "première commande", command: null });
    });
    expect(screen.getByText("Transcription : première commande")).toBeDefined();

    await act(async () => {
      handlers.capturing?.(true);
    });
    expect(screen.queryByText("Transcription : première commande")).toBeNull();
    expect(screen.getByText("Écoute en cours…")).toBeDefined();
  });
});
