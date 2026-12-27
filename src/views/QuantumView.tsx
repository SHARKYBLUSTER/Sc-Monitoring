import { FieldRow } from "../components/FieldRow";
import { Gauge } from "../components/Gauge";
import { Panel } from "../components/Panel";
import { RatioBar } from "../components/RatioBar";
import { informationLevel } from "../services/danger";
import { formatReading, humanizeEnum } from "../services/format";
import type { FieldReading } from "../types";
import type { TelemetryViewProps } from "./viewTypes";

interface InformationRowProps {
  label: string;
  reading?: FieldReading;
}

function InformationRow({ label, reading }: InformationRowProps) {
  const value = formatReading(reading);
  return <FieldRow label={label} value={value} tone={informationLevel(value)} />;
}

export function QuantumView({ snapshot }: TelemetryViewProps) {
  const fields = snapshot.fields;
  const resources = [
    { label: "Carburant H2", reading: fields.h2_fuel },
    { label: "Carburant quantique", reading: fields.qt_fuel },
    { label: "Réserves boost", reading: fields.boost_reserves },
    { label: "Coque", reading: fields.hull },
    { label: "Boucliers", reading: fields.shields },
  ];
  const navigation = [
    { label: "État", reading: fields.qt_state },
    { label: "Destination", reading: fields.qt_dest },
    { label: "ETA", reading: fields.qt_eta },
    { label: "Distance", reading: fields.qt_dist },
  ];
  const vessel = [
    { label: "Nom", reading: fields.veh_name },
    { label: "Classe", reading: fields.veh_class },
    { label: "Constructeur", reading: fields.veh_manufacturer },
    { label: "Type", reading: fields.veh_type },
    { label: "Atterri", reading: fields.is_landed },
    { label: "Train", reading: fields.gear },
    { label: "VTOL", reading: fields.vtol },
    { label: "Transformation", reading: fields.transformation },
    { label: "Phares", reading: fields.lights },
    { label: "Portes ouvertes", reading: fields.doors_open },
    { label: "Portes verrouillées", reading: fields.doors_lock },
  ];
  const contextItems = [
    { label: "Locomotion", value: humanizeEnum(snapshot.context.locomotion) },
    {
      label: "Mode opérateur",
      value: snapshot.context.operator_mode === "quantum_navigation"
        ? "Quantum"
        : humanizeEnum(snapshot.context.operator_mode),
    },
    { label: "Siège", value: snapshot.context.seat_name ?? "N/D" },
  ];

  return (
    <div className="view-stack actor-view quantum-view">
      <h1 className="sr-only">Navigation quantique</h1>
      <div className="actor-grid quantum-grid">
        <Panel title="Ressources essentielles">
          <div className="quantum-resource-grid" role="group" aria-label="Ressources essentielles">
            {resources.map((resource) => (
              <Gauge
                key={resource.label}
                label={resource.label}
                reading={resource.reading}
                size={64}
                compact
                color={resource.reading?.ratio == null ? "unknown" : undefined}
              />
            ))}
          </div>
        </Panel>
        <Panel title="Navigation quantique">
          <dl className="field-list quantum-field-list">
            {navigation.map((item) => <InformationRow key={item.label} {...item} />)}
          </dl>
          <div className="ratio-list quantum-ratio-list" role="group" aria-label="Préparation quantique">
            <RatioBar label="Alignement" reading={fields.qt_spool} />
            <RatioBar label="Calibration" reading={fields.qt_calib} />
          </div>
          <dl className="environment-context quantum-context" aria-label="Contexte de navigation">
            {contextItems.map((item) => (
              <div className="environment-context-item" key={item.label} title={`${item.label} : ${item.value}`}>
                <dt>{item.label}</dt>
                <dd className={`value-${informationLevel(item.value)}`}>{item.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="Vaisseau">
          <dl className="field-list quantum-field-list">
            {vessel.map((item) => <InformationRow key={item.label} {...item} />)}
          </dl>
        </Panel>
      </div>
    </div>
  );
}
