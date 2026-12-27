import { useCallback, useEffect, useState } from "react";
import { AlertStrip } from "./components/AlertStrip";
import { ViewMenu } from "./components/ViewMenu";
import { VitalConstants } from "./components/VitalConstants";
import { VoiceOverlay } from "./components/VoiceOverlay";
import { api, errorMessage, isMock, onViewRequested } from "./services/api";
import { DEFAULT_SETTINGS } from "./services/defaults";
import { headerModeFor, viewForContext, type Navigation } from "./state/navigation";
import { useMonitoring } from "./state/useMonitoring";
import { ActorView } from "./views/ActorView";
import { CombatView } from "./views/CombatView";
import { QuantumView } from "./views/QuantumView";
import { SettingsView } from "./views/SettingsView";
import { StatusView } from "./views/StatusView";

export default function App() {
  const {
    snapshot,
    settings,
    setSettings,
    settingsError,
    setSettingsError,
    pollingError,
    setPollingError,
    reloadSettings,
    retrySnapshot,
  } = useMonitoring();
  const [selected, setSelected] = useState<Navigation>("auto");
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    onViewRequested((view) => {
      setSelected(view);
      setViewMenuOpen(false);
    })
      .then((dispose) => {
        if (active) unlisten = dispose;
        else dispose();
      })
      .catch((cause) => {
        if (active) setActionError(errorMessage(cause));
      });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [setActionError]);

  const runAction = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (cause) {
      setActionError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [setActionError]);

  if (!snapshot) {
    const loadingError = pollingError ?? settingsError ?? actionError;
    return (
      <main className="loading-screen">
        <p className="eyebrow">SC // MONITORING</p>
        <h1>Initialisation de la liaison locale</h1>
        <p>Lecture seule · 127.0.0.1:2942 · aucune frame journalisée</p>
        {loadingError ? <p className="notice error">{loadingError}</p> : null}
        <button
          className="button secondary"
          onClick={() => {
            void reloadSettings();
            retrySnapshot();
          }}
        >
          Réessayer
        </button>
      </main>
    );
  }

  const effectiveSettings = settings ?? DEFAULT_SETTINGS;
  const currentView = selected === "auto" ? viewForContext(snapshot.context.kind) : selected;
  const headerMode = headerModeFor(currentView, snapshot.context.locomotion);
  const viewProps = { snapshot };
  const monitoringView = currentView === "actor"
    || currentView === "quantum"
    || currentView === "pilot"
    || currentView === "combat";
  const staleMonitoring = monitoringView && snapshot.freshness !== "FRESH";
  const staleMessage = snapshot.freshness === "STALE"
    ? "Données obsolètes : aucune progression de séquence depuis au moins 5 s. Les valeurs grisées ne doivent pas être considérées comme actuelles."
    : "Fraîcheur des données inconnue : les valeurs restent grisées jusqu’à réception d’une frame avec une séquence valide.";

  function renderView() {
    switch (currentView) {
      case "actor":
        return <ActorView {...viewProps} />;
      case "quantum":
        return <QuantumView {...viewProps} />;
      case "pilot":
        return <CombatView {...viewProps} variant="scanning" />;
      case "combat":
        return <CombatView {...viewProps} />;
      case "settings":
        return <SettingsView settings={effectiveSettings} onSaved={setSettings} />;
      default:
        return (
          <StatusView
            {...viewProps}
            busy={busy}
            onConnect={() => void runAction(api.connect)}
            onDisconnect={() => void runAction(api.disconnect)}
            onOpenSettings={() => {
              setSelected("settings");
              setViewMenuOpen(false);
            }}
          />
        );
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Aller au contenu</a>
      <header className="app-header" data-stale={staleMonitoring ? "true" : undefined}>
        <div className="brand">
          <ViewMenu
            selected={selected}
            open={viewMenuOpen}
            busy={busy}
            onOpenChange={setViewMenuOpen}
            onSelect={setSelected}
            onToggleFullscreen={() => void runAction(api.toggleFullscreen)}
            onQuit={() => void runAction(api.quit)}
          />
        </div>
        {headerMode === "minimal" ? null : (
          <VitalConstants snapshot={snapshot} combat={headerMode === "seated"} />
        )}
      </header>

      {isMock ? (
        <div className="mock-banner" role="status">
          Démonstration navigateur : données simulées, aucune connexion au jeu.
        </div>
      ) : null}
      {staleMonitoring ? (
        <div className="error-banner stale-banner" role="status">
          <span>{staleMessage}</span>
        </div>
      ) : null}
      {settingsError ? (
        <div className="error-banner" role="alert">
          <span>{settingsError}</span>
          <button onClick={() => void reloadSettings()}>Réessayer</button>
          <button onClick={() => setSettingsError(null)} aria-label="Fermer l’erreur de réglages">Fermer</button>
        </div>
      ) : null}
      {pollingError ? (
        <div className="error-banner" role="alert">
          <span>{pollingError}</span>
          <button onClick={retrySnapshot}>Réessayer</button>
          <button onClick={() => setPollingError(null)} aria-label="Fermer l’erreur de polling">Fermer</button>
        </div>
      ) : null}
      {actionError ? (
        <div className="error-banner" role="alert">
          <span>{actionError}</span>
          <button onClick={() => setActionError(null)} aria-label="Fermer l’erreur d’action">Fermer</button>
        </div>
      ) : null}

      <div className="app-body" data-stale={staleMonitoring ? "true" : undefined}>
        <main id="main-content" className="workspace" tabIndex={-1}>
          {renderView()}
        </main>
      </div>

      <footer className="app-footer" data-stale={staleMonitoring ? "true" : undefined}>
        <AlertStrip snapshot={snapshot} />
        <span className="app-footer-sdk">{snapshot.sdk_schema} · {snapshot.sdk_tag}</span>
      </footer>

      <VoiceOverlay timeoutSeconds={settings?.voice_overlay_timeout_seconds ?? 5} />
    </div>
  );
}
