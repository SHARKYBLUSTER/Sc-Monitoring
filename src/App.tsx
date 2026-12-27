import { useCallback, useEffect, useState } from "react";
import { AlertStrip } from "./components/AlertStrip";
import { ViewMenu } from "./components/ViewMenu";
import { VitalConstants } from "./components/VitalConstants";
import { api, errorMessage, isMock, onViewRequested } from "./services/api";
import { DEFAULT_SETTINGS } from "./services/defaults";
import { headerModeFor, viewForContext, type Navigation } from "./state/navigation";
import { useMonitoring } from "./state/useMonitoring";
import { useVolatileSeries } from "./state/useVolatileSeries";
import { ActorView } from "./views/ActorView";
import { CombatView } from "./views/CombatView";
import { QuantumView } from "./views/QuantumView";
import { SettingsView } from "./views/SettingsView";
import { StatusView } from "./views/StatusView";

export default function App() {
  const { snapshot, settings, setSettings, error, setError, reloadSettings } = useMonitoring();
  const series = useVolatileSeries(snapshot);
  const [selected, setSelected] = useState<Navigation>("auto");
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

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
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [setError]);

  const runAction = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [setError]);

  if (!snapshot) {
    return (
      <main className="loading-screen">
        <p className="eyebrow">SC // MONITORING</p>
        <h1>Initialisation de la liaison locale</h1>
        <p>Lecture seule · 127.0.0.1:2942 · aucune frame journalisée</p>
        {error ? <p className="notice error">{error}</p> : null}
        <button className="button secondary" onClick={() => void reloadSettings()}>
          Réessayer
        </button>
      </main>
    );
  }

  const effectiveSettings = settings ?? DEFAULT_SETTINGS;
  const currentView = selected === "auto" ? viewForContext(snapshot.context.kind) : selected;
  const headerMode = headerModeFor(currentView, snapshot.context.locomotion);
  const viewProps = { snapshot, series };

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
      <header className="app-header">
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
      {error ? (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="Fermer le message d’erreur">Fermer</button>
        </div>
      ) : null}

      <div className="app-body">
        <main id="main-content" className="workspace" tabIndex={-1}>
          {renderView()}
        </main>
      </div>

      <footer className="app-footer">
        <AlertStrip snapshot={snapshot} />
        <span className="app-footer-sdk">{snapshot.sdk_schema} · {snapshot.sdk_tag}</span>
      </footer>
    </div>
  );
}
