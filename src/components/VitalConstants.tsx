import { integrityRatioLevel, vehicleFlightLevel } from "../services/combat";
import type { FieldReading, MonitoringSnapshot } from "../types";
import { Gauge } from "./Gauge";
import { VitalGauge } from "./VitalGauge";

const TRAILING_VITALS = [
  { id: "hunger", label: "Faim" },
  { id: "thirst", label: "Soif" },
] as const;

const VEHICLE_POWER = [
  { id: "pwr_plants", label: "Centrale", shortLabel: "Centrale" },
  { id: "pwr_engines", label: "Moteurs", shortLabel: "Moteurs" },
  { id: "pwr_weapons", label: "Armes", shortLabel: "Armes" },
  { id: "pwr_coolers", label: "Refroidissement", shortLabel: "Refroid." },
  { id: "pwr_life_support", label: "Support vie", shortLabel: "Support vie" },
  { id: "pwr_gravity_gen", label: "Générateurs de gravité", shortLabel: "Gravité" },
  { id: "pwr_sensors", label: "Capteurs et radar", shortLabel: "Capteurs" },
  { id: "pwr_shields", label: "Générateurs de boucliers", shortLabel: "Gén. boucliers" },
  { id: "pwr_shield_emitters", label: "Émetteurs de boucliers", shortLabel: "Émet. boucliers" },
] as const;

const VEHICLE_FLIGHT = [
  { id: "is_landed", label: "Atterri", shortLabel: "Atterri" },
  { id: "gear", label: "Train d’atterrissage", shortLabel: "Train" },
  { id: "vtol", label: "VTOL", shortLabel: "VTOL" },
  { id: "transformation", label: "Transformation", shortLabel: "XFORM" },
] as const;

function IntegrityGauge({ label, reading }: { label: string; reading?: FieldReading }) {
  const level = integrityRatioLevel(reading);
  return (
    <div className="vital-integrity-gauge" data-ratio-level={level}>
      <Gauge label={label} reading={reading} size={75} compact color={level} />
    </div>
  );
}

function VehiclePowerIndicator({
  label,
  shortLabel,
  reading,
}: {
  label: string;
  shortLabel: string;
  reading?: FieldReading;
}) {
  const on = reading?.on;
  const state = on === true ? "on" : on === false ? "off" : "unknown";
  const value = state === "unknown" ? "N/D" : state === "on" ? "ON" : "OFF";
  return (
    <div
      className={`vehicle-power-state vehicle-power-${state}`}
      data-power-state={state}
      role="img"
      aria-label={`${label} : ${value}`}
      title={`${label} : ${value}`}
    >
      <span className="vehicle-power-label" aria-hidden="true">{shortLabel}</span>
      <strong aria-hidden="true">{value}</strong>
    </div>
  );
}

function VehicleFlightIndicator({
  id,
  label,
  shortLabel,
  reading,
}: {
  id: string;
  label: string;
  shortLabel: string;
  reading?: FieldReading;
}) {
  const on = reading?.on;
  const text = reading?.text.trim() || reading?.bare.trim() || "";
  const value = reading
    ? text || (on === true ? "ON" : on === false ? "OFF" : "N/D")
    : "N/D";
  const state = !reading || value === "N/D" || value === "UNKNOWN" || value === "—"
    ? "unknown"
    : on === null
      ? "known"
      : on
        ? "on"
        : "off";
  const level = vehicleFlightLevel(reading);
  return (
    <div
      className={`vehicle-flight-state vehicle-flight-${level}`}
      data-flight-field={id}
      data-flight-state={state}
      data-flight-level={level}
      role="img"
      aria-label={`${label} : ${value}`}
      title={`${label} : ${value}`}
    >
      <span className="vehicle-flight-label" aria-hidden="true">{shortLabel}</span>
      <strong aria-hidden="true">{value}</strong>
    </div>
  );
}

export function VitalConstants({
  snapshot,
  combat = false,
}: {
  snapshot: Pick<MonitoringSnapshot, "fields">;
  combat?: boolean;
}) {
  return (
    <div
      className={`vital-constants${combat ? " vital-constants-combat" : ""}`}
      role="group"
      aria-label={combat ? "Intégrité du vaisseau et alimentation du véhicule" : "Constantes vitales"}
    >
      {combat ? (
        <>
          <div className="combat-integrity-gauges">
            <IntegrityGauge label="Coque" reading={snapshot.fields.hull} />
            <IntegrityGauge label="Boucliers globaux" reading={snapshot.fields.shields} />
          </div>
          <div className="vehicle-flight-grid" role="group" aria-label="État de vol du véhicule">
            {VEHICLE_FLIGHT.map((system) => (
              <VehicleFlightIndicator
                key={system.id}
                id={system.id}
                label={system.label}
                shortLabel={system.shortLabel}
                reading={snapshot.fields[system.id]}
              />
            ))}
          </div>
          <div className="vehicle-power-grid" role="group" aria-label="Alimentation du véhicule">
            {VEHICLE_POWER.map((system) => (
              <VehiclePowerIndicator
                key={system.id}
                label={system.label}
                shortLabel={system.shortLabel}
                reading={snapshot.fields[system.id]}
              />
            ))}
          </div>
        </>
      ) : (
        <>
          <VitalGauge label="Santé" reading={snapshot.fields.health} size={75} compact />
          <VitalGauge label="Oxygène" reading={snapshot.fields.oxygen} size={75} compact />
          {TRAILING_VITALS.map((vital) => (
            <VitalGauge
              key={vital.id}
              label={vital.label}
              reading={snapshot.fields[vital.id]}
              size={75}
              compact
            />
          ))}
        </>
      )}
    </div>
  );
}
