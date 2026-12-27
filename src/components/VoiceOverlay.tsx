import { useEffect, useState } from "react";
import { onVoiceCapturing, onVoiceResult } from "../services/api";
import type { VoiceResultPayload } from "../types";

/**
 * Retour vocal global : superposition centrée, visible quelle que soit la vue
 * active. Affiche « Écoute en cours… » dès le début d'une commande vocale
 * (push-to-talk global ou bouton de la vue Réglages), puis la transcription
 * et l'issue de la commande. Le résultat est effacé automatiquement après
 * `timeoutSeconds` (0 = persistant jusqu'à la commande suivante).
 */
export function VoiceOverlay({ timeoutSeconds }: { timeoutSeconds: number }) {
  const [capturing, setCapturing] = useState(false);
  const [result, setResult] = useState<VoiceResultPayload | null>(null);

  useEffect(() => {
    let active = true;
    let unlistenCapturing: (() => void) | undefined;
    let unlistenResult: (() => void) | undefined;
    void onVoiceCapturing((value) => {
      if (!active) return;
      setCapturing(value);
      if (value) setResult(null);
    }).then((unlisten) => {
      if (active) unlistenCapturing = unlisten;
      else unlisten();
    });
    void onVoiceResult((payload) => {
      if (!active) return;
      setCapturing(false);
      setResult(payload);
    }).then((unlisten) => {
      if (active) unlistenResult = unlisten;
      else unlisten();
    });
    return () => {
      active = false;
      unlistenCapturing?.();
      unlistenResult?.();
    };
  }, []);

  useEffect(() => {
    if (!result || timeoutSeconds <= 0) return;
    const timer = window.setTimeout(() => setResult(null), timeoutSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [result, timeoutSeconds]);

  if (!capturing && !result) return null;

  return (
    <div className="voice-overlay" aria-live="polite">
      {capturing ? <p className="voice-overlay-listening">Écoute en cours…</p> : null}
      {result ? (
        <div className={`voice-overlay-result ${result.ok ? "ok" : "error"}`}>
          {result.command ? (
            <>
              <p>Transcription : {result.text}</p>
              <p>Commande : {result.command}</p>
            </>
          ) : (
            <p>
              {result.ok ? `Transcription : ${result.text}` : `Échec : ${result.text}`}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
