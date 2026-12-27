import { BodyMeasuresGrid } from "../components/BodyMeasuresGrid";
import { EnvironmentGrid } from "../components/EnvironmentGrid";
import { FieldRow } from "../components/FieldRow";
import { Panel } from "../components/Panel";
import { actorFieldLevel } from "../services/danger";
import { formatNumber } from "../services/format";
import type { TelemetryViewProps } from "./viewTypes";

export function ActorView({ snapshot }: TelemetryViewProps) {
  const fields = snapshot.fields;
  const contract = snapshot.tracked_contract;
  return (
    <div className="view-stack actor-view actor-on-foot-view">
      <h1 className="sr-only">A pied</h1>
      <div className="actor-grid">
        <Panel title="Mesures corporelles" hideHeader>
          <BodyMeasuresGrid snapshot={snapshot} />
        </Panel>
        <Panel title="Environnement" hideHeader>
          <EnvironmentGrid snapshot={snapshot} />
        </Panel>
        <div className="actor-position-stack">
          <Panel title="Position et juridiction" hideHeader>
            <dl className="field-list">
              <FieldRow label="Position" reading={fields.location} tone={actorFieldLevel("location", fields.location)} />
              <FieldRow label="Système" reading={fields.location_system} tone={actorFieldLevel("location_system", fields.location_system)} />
              <FieldRow label="Juridiction" reading={fields.jurisdiction} tone={actorFieldLevel("jurisdiction", fields.jurisdiction)} />
              <FieldRow label="Zone d’armistice" reading={fields.armistice_zone} tone={actorFieldLevel("armistice_zone", fields.armistice_zone)} />
              <FieldRow label="Statut judiciaire" reading={fields.crime_stat} tone={actorFieldLevel("crime_stat", fields.crime_stat)} />
            </dl>
          </Panel>
          <Panel title="uec_balance" hideHeader className="actor-uec-panel">
            <dl className="field-list" aria-label="United Earth Credits balance">
              <FieldRow
                label="Player handle"
                value={snapshot.context.player_name}
                tone="neutral"
                title={snapshot.context.player_name || undefined}
              />
              <FieldRow label="UEC Balance" reading={fields.uec} tone="neutral" />
            </dl>
          </Panel>
          <Panel title="Contrat suivi" className="actor-contract-panel">
            {contract ? (
              <dl className="field-list">
                <FieldRow label="Titre" value={contract.title ?? "N/D"} />
                <FieldRow label="Objectif" value={contract.objective ?? "N/D"} />
                <FieldRow
                  label="Progression"
                  value={`${formatNumber(contract.objectives_completed, 0)} / ${formatNumber(contract.objectives_total, 0)}`}
                />
                <FieldRow label="Révision" value={formatNumber(contract.revision, 0)} />
                <FieldRow label="Mise à jour en attente" value={contract.pending ? "Oui" : "Non"} />
              </dl>
            ) : (
              <p className="empty-state">Aucun contrat suivi dans la frame courante.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
