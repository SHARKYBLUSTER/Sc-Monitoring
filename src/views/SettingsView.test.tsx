import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../services/defaults";
import { SettingsView } from "./SettingsView";

afterEach(cleanup);

function renderView() {
  return render(<SettingsView settings={{ ...DEFAULT_SETTINGS }} onSaved={() => undefined} />);
}

describe("vue Réglages — commandes vocales", () => {
  it("affiche les sélecteurs de modèles et les réglages voix", () => {
    renderView();

    const stt = screen.getByLabelText("Modèle de transcription (STT)") as HTMLSelectElement;
    expect(stt.value).toBe("voxtral-mini-transcribe-3");
    expect(Array.from(stt.options).map((option) => option.value)).toEqual([
      "voxtral-mini-transcribe-3",
    ]);

    const llm = screen.getByLabelText("Modèle de langage (LLM)") as HTMLSelectElement;
    expect(llm.value).toBe("ministral-8b-latest");
    expect(Array.from(llm.options).map((option) => option.value)).toEqual([
      "ministral-3b-latest",
      "ministral-8b-latest",
      "ministral-14b-latest",
      "mistral-small-latest",
    ]);

    const tts = screen.getByLabelText("Modèle de synthèse vocale (TTS)") as HTMLSelectElement;
    expect(tts.value).toBe("voxtral-mini-tts-3-0");
    expect(Array.from(tts.options).map((option) => option.value)).toEqual([
      "voxtral-mini-tts-3-0",
      "voxtral-mini-tts-3-1",
    ]);

    const voiceId = screen.getByLabelText("Voix TTS (voice_id Mistral)") as HTMLSelectElement;
    expect(voiceId.tagName).toBe("SELECT");
    expect(voiceId.value).toBe("voice_592");
    const voiceLabels = Array.from(voiceId.options).map((option) => option.textContent);
    expect(voiceLabels).toContain("Marie — Français (Voxtral 3)");
    // Modèle Voxtral 3 : les voix Voxtral 2 sont filtrées (erreur API 3051 sinon).
    expect(voiceLabels).not.toContain("Jane neutre — Anglais UK (Voxtral 2)");

    const feedback = screen.getByLabelText("Feedback vocal (TTS) après une commande") as HTMLInputElement;
    expect(feedback.checked).toBe(false);

    const commandsToggle = screen.getByLabelText(
      "Commandes vocales actives (classification LLM et actions)",
    ) as HTMLInputElement;
    expect(commandsToggle.checked).toBe(false);

    const overlayTimeout = screen.getByLabelText(
      "Durée d’affichage du retour vocal (s, 0 = persistant)",
    ) as HTMLInputElement;
    expect(overlayTimeout.value).toBe("5");

    const confidence = screen.getByLabelText("Seuil de confiance des commandes (%)") as HTMLInputElement;
    expect(confidence.value).toBe("70");
  });

  it("préserve une voix hors famille comme option personnalisée sans correction automatique", () => {
    // Voix Voxtral 2 enregistrée avec un modèle Voxtral 3 : valeur préservée.
    render(
      <SettingsView
        settings={{ ...DEFAULT_SETTINGS, tts_voice_id: "gb_jane_neutral" }}
        onSaved={() => undefined}
      />,
    );
    const voiceId = screen.getByLabelText("Voix TTS (voice_id Mistral)") as HTMLSelectElement;
    expect(voiceId.value).toBe("gb_jane_neutral");
    expect(Array.from(voiceId.options).map((option) => option.textContent)).toContain(
      "gb_jane_neutral (personnalisée)",
    );
  });

  it("remplace la voix incompatible quand le modèle TTS change", () => {
    render(
      <SettingsView
        settings={{ ...DEFAULT_SETTINGS, tts_voice_id: "gb_jane_neutral" }}
        onSaved={() => undefined}
      />,
    );
    const voiceId = screen.getByLabelText("Voix TTS (voice_id Mistral)") as HTMLSelectElement;
    const tts = screen.getByLabelText("Modèle de synthèse vocale (TTS)") as HTMLSelectElement;
    fireEvent.change(tts, { target: { value: "voxtral-mini-tts-3-1" } });
    // gb_jane_neutral (Voxtral 2) est incompatible : retour à la première voix Voxtral 3.
    expect(voiceId.value).toBe("voice_592");
  });

  it("propose les périphériques audio simulés avec une option défaut système", async () => {
    renderView();

    const mic = screen.getByLabelText("Micro (entrée audio)") as HTMLSelectElement;
    const output = screen.getByLabelText("Casque / haut-parleurs (sortie audio)") as HTMLSelectElement;
    expect(mic.value).toBe("");
    expect(output.value).toBe("");

    await waitFor(() => {
      expect(Array.from(mic.options).map((option) => option.value)).toContain(
        "Micro simulé (mode navigateur)",
      );
      expect(Array.from(output.options).map((option) => option.value)).toContain(
        "Casque simulé (mode navigateur)",
      );
    });
    expect(Array.from(mic.options)[0].value).toBe("");
    expect(Array.from(output.options)[0].textContent).toBe("Défaut système");
  });

  it("refuse un seuil de confiance hors limites à la sauvegarde", async () => {
    const { container } = renderView();

    const confidence = screen.getByLabelText("Seuil de confiance des commandes (%)");
    fireEvent.change(confidence, { target: { value: "150" } });
    const form = container.querySelector("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form as HTMLFormElement);

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("Seuil de confiance vocal invalide");
    });
  });

  it("affiche un statut persistant de validité de la clé, sans jamais montrer la clé", async () => {
    renderView();

    expect(screen.getByText("Aucune clé API enregistrée")).toBeDefined();
    expect(screen.getByText("Aucun test de clé effectué pour le moment.")).toBeDefined();
    const input = screen.getByLabelText("Nouvelle clé API Mistral") as HTMLInputElement;
    expect(input.type).toBe("password");

    fireEvent.change(input, { target: { value: "cle-secrete-de-test" } });
    fireEvent.click(screen.getByRole("button", { name: "Tester la clé saisie" }));

    await waitFor(() => {
      expect(screen.getByText(/clé INVALIDE/).textContent).toContain("uniquement dans Tauri");
    });
    expect(document.body.textContent).not.toContain("cle-secrete-de-test");

    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la clé" }));
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("uniquement dans Tauri");
    });
    expect(input.value).toBe("");
  });

  it("affiche le résultat du test micro avec son niveau crête", async () => {
    renderView();

    fireEvent.click(screen.getByRole("button", { name: "Tester le micro (2 s)" }));
    await waitFor(() => {
      expect(screen.getByText(/niveau crête 42 %/).textContent).toContain("Micro simulé");
    });
    expect(screen.getByRole("img", { name: "Niveau micro 42 %" })).toBeDefined();
  });

  it("affiche le périphérique de lecture du test TTS", async () => {
    renderView();

    fireEvent.click(screen.getByRole("button", { name: "Tester la voix (TTS)" }));
    await waitFor(() => {
      expect(screen.getByText(/Voix jouée sur/).textContent).toContain("Casque simulé");
    });
  });

  it("transcrit une commande push-to-talk simulée au relâchement", async () => {
    renderView();

    const talk = screen.getByRole("button", { name: "Maintenir pour parler" });
    fireEvent.mouseDown(talk);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Écoute en cours/ })).toBeDefined();
    });

    fireEvent.mouseUp(screen.getByRole("button", { name: /Écoute en cours/ }));
    await waitFor(() => {
      expect(screen.getByText(/^Transcription :/).textContent).toContain("vue connexion");
    });
  });

  it("expose les bindings push-to-talk et détecte une combinaison simulée", async () => {
    renderView();

    const hotkey = screen.getByLabelText("Raccourci push-to-talk global (clavier)") as HTMLInputElement;
    const joystick = screen.getByLabelText("Bouton manette / joystick push-to-talk") as HTMLInputElement;
    expect(hotkey.value).toBe("");
    expect(joystick.value).toBe("");

    const detectButtons = screen.getAllByRole("button", { name: "Détecter" });
    expect(detectButtons).toHaveLength(2);
    fireEvent.click(detectButtons[0]);

    await waitFor(() => {
      expect(hotkey.value).toBe("Ctrl+Shift+V");
    });
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("Raccourci détecté");
    });

    fireEvent.click(screen.getAllByRole("button", { name: "Détecter" })[1]);
    await waitFor(() => {
      expect(joystick.value).toBe("Manette simulée (mode navigateur)|0");
    });

    fireEvent.click(screen.getByRole("button", { name: "Effacer les raccourcis" }));
    await waitFor(() => {
      expect(hotkey.value).toBe("");
      expect(joystick.value).toBe("");
    });
  });

  it("affiche le statut des écouteurs PTT", async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText(/Écouteurs PTT/).textContent).toContain("clavier");
    });
    const status = screen.getByText(/Écouteurs PTT/).textContent ?? "";
    expect(status).toContain("actif");
    expect(status).toContain("manette");
  });

  it("regroupe voix, clé API et micro dans une seule carte avec l'enregistrement en bas", () => {
    const { container } = renderView();

    const panels = Array.from(container.querySelectorAll("section.panel"));
    const voicePanel = panels.find((panel) =>
      panel.textContent?.includes("Commandes vocales (IA Mistral)"),
    );
    expect(voicePanel).toBeDefined();
    const text = voicePanel?.textContent ?? "";
    expect(text).toContain("Clé API Mistral");
    expect(text).toContain("Tester le micro (2 s)");
    expect(text).toContain("Maintenir pour parler");
    expect(text).toContain("Raccourci push-to-talk global (clavier)");
    // La clé API est la première section de la carte.
    expect(text.indexOf("Clé API Mistral")).toBeLessThan(text.indexOf("Modèle de transcription"));

    const buttons = Array.from(voicePanel?.querySelectorAll("button") ?? []);
    const save = buttons.find((button) => button.textContent === "Enregistrer les réglages");
    expect(save).toBeDefined();
    expect(save?.getAttribute("type")).toBe("submit");
    // Le bouton d'enregistrement est bien après les détections dans la carte.
    const detectIndex = buttons.findIndex((button) => button.textContent === "Détecter");
    const saveIndex = buttons.indexOf(save as HTMLButtonElement);
    expect(saveIndex).toBeGreaterThan(detectIndex);

    // Plus de panneau séparé pour la clé API.
    expect(container.textContent).not.toContain("Clé API Mistral et micro");
  });
});
