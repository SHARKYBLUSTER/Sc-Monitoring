import { FieldRow } from "../components/FieldRow";
import { Panel } from "../components/Panel";
import {
  connectionLabels,
  formatAge,
  formatSequence,
  freshnessLabels,
  humanizeEnum,
} from "../services/format";
import { APP_VERSION } from "../services/version";
import type { ConnectionStatus, MonitoringSnapshot } from "../types";
import type { StatusViewProps } from "./viewTypes";

const connectionTones = {
  OFFLINE: "unknown",
  CONNECTING: "warning",
  CONNECTED: "blue",
  AUTH_REQUIRED: "warning",
  ERROR: "critical",
} as const satisfies Record<ConnectionStatus, "unknown" | "warning" | "blue" | "critical">;

function connectionTone(snapshot: Pick<MonitoringSnapshot, "connection" | "freshness">) {
  if (snapshot.connection === "CONNECTED" && snapshot.freshness !== "FRESH") {
    return "warning" as const;
  }
  return connectionTones[snapshot.connection];
}

export function StatusView({
  snapshot,
  busy,
  onConnect,
  onDisconnect,
  onOpenSettings,
}: StatusViewProps) {
  const connected = snapshot.connection === "CONNECTED";
  return (
    <div className="view-stack actor-view actor-on-foot-view status-connection-view">
      <h1 className="sr-only">Centre de connexion</h1>
      <div className="actor-grid">
        <Panel title="Liaison telemetry" hideHeader>
          <dl className="field-list">
            <FieldRow
              label="Connexion"
              value={connectionLabels[snapshot.connection]}
              tone={connectionTone(snapshot)}
            />
            <FieldRow label="Fraîcheur" value={freshnessLabels[snapshot.freshness]} />
            <FieldRow label="Dernière frame" value={formatAge(snapshot.frame_age_ms)} />
            <FieldRow label="Séquence" value={formatSequence(snapshot.frame_sequence)} />
            <FieldRow label="Schéma SDK" value={snapshot.sdk_schema} />
            <FieldRow label="Version SDK" value={snapshot.sdk_tag} />
            <FieldRow label="Version SC Monitoring" value={APP_VERSION} tone="neutral" />
            <FieldRow
              label="Détail technique"
              value={snapshot.connection_detail ?? "Aucun"}
            />
          </dl>
          <div className="button-row">
            {connected ? (
              <button className="button secondary" onClick={onDisconnect} disabled={busy}>
                Se déconnecter
              </button>
            ) : (
              <button className="button primary" onClick={onConnect} disabled={busy}>
                Connecter
              </button>
            )}
            {snapshot.connection === "AUTH_REQUIRED" ? (
              <button className="button secondary" onClick={onOpenSettings}>
                Gérer la passphrase
              </button>
            ) : null}
          </div>
          <p className="notice neutral">
            Lecture via <code>connect</code> et <code>telemetry_stream</code> uniquement.
            Aucune action de jeu, aucun journal de frame.
          </p>
        </Panel>

        <Panel title="Contexte détecté" hideHeader>
          <dl className="field-list">
            <FieldRow label="Contexte brut" value={humanizeEnum(snapshot.context.raw_kind.toLowerCase())} />
            <FieldRow label="Contexte stabilisé" value={humanizeEnum(snapshot.context.kind.toLowerCase())} />
            <FieldRow label="Locomotion" value={humanizeEnum(snapshot.context.locomotion)} />
            <FieldRow label="Rôle équipage" value={humanizeEnum(snapshot.context.crew_role)} />
            <FieldRow label="Mode opérateur" value={humanizeEnum(snapshot.context.operator_mode)} />
            <FieldRow label="Siège" value={snapshot.context.seat_name ?? "N/D"} />
            <FieldRow label="Menu ouvert" value={snapshot.context.menu_open ? "Oui" : "Non"} />
          </dl>
        </Panel>
      </div>
    </div>
  );
}
