import { alertLabels, fieldLabel, formatRatio } from "../services/format";
import type { AlertLevel, MonitoringSnapshot } from "../types";

const levelRank: Record<AlertLevel, number> = {
  NOMINAL: 0,
  WARNING: 1,
  CRITICAL: 2,
};

export function AlertStrip({
  snapshot,
}: {
  snapshot: Pick<MonitoringSnapshot, "alerts" | "fields">;
}) {
  const sortedAlerts = [...snapshot.alerts]
    .sort((left, right) => levelRank[right.level] - levelRank[left.level]);
  const state = snapshot.alerts.some((alert) => alert.level === "CRITICAL")
    ? "critical"
    : snapshot.alerts.some((alert) => alert.level === "WARNING")
      ? "warning"
      : snapshot.alerts.length > 0
        ? "nominal"
        : "empty";

  return (
    <div
      className={`alert-strip alert-strip-${state}`}
      role="group"
      aria-label={`Alertes : ${snapshot.alerts.length}`}
    >
      <div className="alert-strip-heading">
        <span>Alertes</span>
        <strong>{snapshot.alerts.length}</strong>
      </div>
      {snapshot.alerts.length === 0 ? (
        <span className="alert-strip-empty">Aucune alerte</span>
      ) : (
        <div className="alert-strip-list">
          {sortedAlerts.map((alert) => {
            const label = fieldLabel(alert.field_id, snapshot.fields[alert.field_id]);
            const value = formatRatio(alert.ratio);
            const level = alert.level.toLowerCase();
            return (
              <div
                key={alert.field_id}
                className={`alert-strip-item alert-strip-${level}`}
                title={`${label} — ${alertLabels[alert.level]} : ${value}`}
              >
                <span className="alert-strip-dot" aria-hidden="true" />
                <span className="alert-strip-label">{label}</span>
                <strong>{value}</strong>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
