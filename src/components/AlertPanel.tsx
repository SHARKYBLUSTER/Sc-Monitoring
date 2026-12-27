import { alertLabels, fieldLabel, formatRatio } from "../services/format";
import type { MonitoringSnapshot } from "../types";
import { Panel } from "./Panel";

export function AlertPanel({ snapshot }: { snapshot: MonitoringSnapshot }) {
  return (
    <Panel
      title="Alertes"
      subtitle="Seuils applicatifs et niveaux du catalogue SDK"
      className={snapshot.alerts.length > 0 ? "panel-alerts" : ""}
    >
      {snapshot.alerts.length === 0 ? (
        <p className="empty-state value-nominal">Aucune alerte active.</p>
      ) : (
        <ul className="alert-list">
          {snapshot.alerts.map((alert) => (
            <li key={alert.field_id} className={`alert-${alert.level.toLowerCase()}`}>
              <div>
                <strong>{fieldLabel(alert.field_id, snapshot.fields[alert.field_id])}</strong>
                <span>{alertLabels[alert.level]}</span>
              </div>
              <span>{formatRatio(alert.ratio)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
