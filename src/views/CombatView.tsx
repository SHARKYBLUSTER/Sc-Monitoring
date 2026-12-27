import { FieldRow } from "../components/FieldRow";
import { Panel } from "../components/Panel";
import { annunciatorFlashing, annunciatorLevel, boostRatioLevel, combatRatioLevel, doorLockLevel, doorOpenLevel, flightSwitchLevel, spooledLevel } from "../services/combat";
import { informationLevel, type ActorFieldLevel } from "../services/danger";
import { clamp01, formatRatio, formatReading } from "../services/format";
import type { FieldReading } from "../types";
import type { TelemetryViewProps } from "./viewTypes";

type CombatVariant = "combat" | "scanning";
type FlightIconName =
  | "speed"
  | "altitude"
  | "radar-altitude"
  | "vertical-speed"
  | "heading"
  | "acceleration"
  | "acceleration-max"
  | "mode";

const FLIGHT_INSTRUMENTS = [
  { id: "speed", label: "Vitesse", icon: "speed" },
  { id: "alt", label: "Altitude", icon: "altitude" },
  { id: "radar_alt", label: "Altitude radar", icon: "radar-altitude" },
  { id: "vsi", label: "Vitesse verticale", icon: "vertical-speed" },
  { id: "heading", label: "Cap", icon: "heading" },
  { id: "g_current", label: "Accélération", icon: "acceleration" },
  { id: "g_max", label: "Accélération max", icon: "acceleration-max" },
  { id: "master_mode", label: "Mode maître", icon: "mode" },
] as const satisfies readonly { id: string; label: string; icon: FlightIconName }[];

const FLIGHT_ICON_PATHS: Record<FlightIconName, string> = {
  speed: "M5 23a12 12 0 1 1 22 0M16 17l7-7M13 17h6",
  altitude: "M16 4v24M10 10l6-6 6 6M10 22l6 6 6-6M7 16h18",
  "radar-altitude": "M4 25h24M7 25a9 9 0 0 1 18 0M16 25V12M11 17l5-5 5 5",
  "vertical-speed": "M16 27V5M9 12l7-7 7 7M7 23h18",
  heading: "M16 3a13 13 0 1 0 0 26 13 13 0 0 0 0-26ZM20 12l-2 6-6 2 2-6 6-2Z",
  acceleration: "M4 26h24M7 22l5-6 4 3 8-11M19 8h5v5",
  "acceleration-max": "M4 27h24M8 20l8-8 8 8M8 12l8-8 8 8",
  mode: "M5 7h22M5 16h22M5 25h22M11 4v6M21 13v6M14 22v6",
};

function FlightIcon({ name }: { name: FlightIconName }) {
  return (
    <svg
      className="scanning-instrument-icon"
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={FLIGHT_ICON_PATHS[name]} />
    </svg>
  );
}

function FlightInstrument({
  id,
  label,
  icon,
  reading,
}: {
  id: string;
  label: string;
  icon: FlightIconName;
  reading?: FieldReading;
}) {
  const formatted = formatReading(reading);
  const missing = !reading || informationLevel(formatted) === "unknown";
  const bare = missing ? "" : reading?.bare.trim() || "";
  const value = missing ? "N/D" : bare || formatted;
  const unit = bare ? reading?.unit?.trim() || "" : "";
  const accessibleValue = `${value}${unit ? ` ${unit}` : ""}`;
  return (
    <div
      className={`scanning-instrument${missing ? " scanning-instrument-unknown" : ""}`}
      data-flight-instrument={id}
      data-available={!missing}
      role="img"
      aria-label={`${label} : ${accessibleValue}`}
      title={`${label} : ${accessibleValue}`}
    >
      <FlightIcon name={icon} />
      <div className="scanning-instrument-copy" aria-hidden="true">
        <span className="scanning-instrument-label">{label}</span>
        <div className="scanning-instrument-reading">
          <strong>{value}</strong>
          {unit ? <small>{unit}</small> : null}
        </div>
      </div>
    </div>
  );
}

interface CombatViewProps extends TelemetryViewProps {
  variant?: CombatVariant;
}

interface InformationRowProps {
  label: string;
  reading?: FieldReading;
  value?: string;
  tone?: ActorFieldLevel;
}

function InformationRow({ label, reading, value, tone }: InformationRowProps) {
  const formatted = value ?? formatReading(reading);
  return <FieldRow label={label} value={formatted} tone={tone ?? informationLevel(formatted)} />;
}

function ShieldHistogram({ label, reading }: { label: string; reading?: FieldReading }) {
  const level = combatRatioLevel(reading);
  const rawRatio = reading?.ratio;
  const ratio = rawRatio === null || rawRatio === undefined || !Number.isFinite(rawRatio)
    ? null
    : rawRatio;
  const normalized = ratio === null ? 0 : clamp01(ratio);
  const value = formatRatio(ratio);
  return (
    <div
      className={`combat-histogram combat-ratio combat-ratio-${level}`}
      data-ratio-level={level}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={ratio === null ? undefined : Math.round(normalized * 100)}
      aria-valuetext={value}
    >
      <strong>{value}</strong>
      <div className="combat-histogram-track" aria-hidden="true">
        <span style={{ height: `${normalized * 100}%` }} />
      </div>
      <span>{label}</span>
    </div>
  );
}

function BoostStatus({
  reserves,
  engaged,
  critical,
}: {
  reserves?: FieldReading;
  engaged?: FieldReading;
  critical?: FieldReading;
}) {
  const rawRatio = reserves?.ratio;
  const ratio = rawRatio === null || rawRatio === undefined || !Number.isFinite(rawRatio)
    ? null
    : rawRatio;
  const normalized = ratio === null ? 0 : clamp01(ratio);
  const level = boostRatioLevel(reserves, critical);
  const engagedState = engaged?.on === true ? "on" : engaged?.on === false ? "off" : "unknown";
  const criticalState = critical?.on === true ? "on" : critical?.on === false ? "off" : "unknown";
  const value = formatRatio(ratio);
  const status = criticalState === "on"
    ? "CRITICAL"
    : engagedState === "on"
      ? "ENGAGED"
      : engagedState === "off"
        ? "OFF"
        : "N/D";
  const className = [
    "boost-status",
    `boost-status-${level}`,
    criticalState === "on" ? "boost-status-flashing" : "",
  ].filter(Boolean).join(" ");
  return (
    <div
      className={className}
      data-boost-level={level}
      data-boost-engaged={engagedState}
      data-boost-critical={criticalState}
    >
      <div className="boost-status-heading">
        <span>Réserves de boost</span>
        <strong>{value} · {status}</strong>
      </div>
      <div
        className="boost-status-track"
        role="meter"
        aria-label="Réserves de boost"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={ratio === null ? undefined : Math.round(normalized * 100)}
        aria-valuetext={`${value} — ${status}`}
      >
        <span style={{ width: `${normalized * 100}%` }} />
      </div>
    </div>
  );
}

function AnnunciatorIndicator({ label, reading }: { label: string; reading?: FieldReading }) {
  const level = annunciatorLevel(reading);
  const flashing = annunciatorFlashing(reading);
  const value = formatReading(reading);
  const state = level === "yellow"
    ? `Alerte mineure${flashing ? " clignotante" : ""}`
    : level === "red"
      ? `Alerte majeure${flashing ? " clignotante" : ""}`
      : level === "blue"
        ? "Normal"
        : "Donnée indisponible";
  const className = [
    "combat-annunciator",
    `combat-annunciator-${level}`,
    flashing ? "combat-annunciator-flashing" : "",
  ].filter(Boolean).join(" ");
  return (
    <div
      className={className}
      data-annunciator={label}
      data-level={level}
      data-flashing={flashing}
      role="img"
      aria-label={`${label} : ${value} — ${state}`}
    >
      <span className="combat-annunciator-light" aria-hidden="true" />
      <div className="combat-annunciator-copy">
        <strong>{label}</strong>
        <span>{value}</span>
      </div>
    </div>
  );
}

export function CombatView({ snapshot, variant = "combat" }: CombatViewProps) {
  const scanning = variant === "scanning";
  const fields = snapshot.fields;
  const weapons = snapshot.weapons;
  const flightAids = [
    { label: "Mode maître", reading: fields.master_mode, tone: flightSwitchLevel(fields.master_mode) },
    { label: "IFCS couplé", reading: fields.ifcs_coupled, tone: flightSwitchLevel(fields.ifcs_coupled) },
    { label: "Stabilité assistée", reading: fields.ifcs_stability, tone: flightSwitchLevel(fields.ifcs_stability) },
    { label: "ESP", reading: fields.ifcs_esp, tone: flightSwitchLevel(fields.ifcs_esp) },
    { label: "Compensation gravité", reading: fields.ifcs_gravity_comp, tone: flightSwitchLevel(fields.ifcs_gravity_comp) },
    { label: "G-safe", reading: fields.ifcs_g_safe, tone: flightSwitchLevel(fields.ifcs_g_safe) },
    { label: "Limiteur de vitesse", reading: fields.ifcs_speed_limiter, tone: flightSwitchLevel(fields.ifcs_speed_limiter) },
    { label: "Croisière", reading: fields.ifcs_cruise, tone: flightSwitchLevel(fields.ifcs_cruise) },
    { label: "Frein spatial + boost", reading: fields.ifcs_spacebrake_boost, tone: flightSwitchLevel(fields.ifcs_spacebrake_boost) },
    { label: "Portes", reading: fields.doors_open, tone: doorOpenLevel(fields.doors_open) },
    { label: "Verrouillage", reading: fields.doors_lock, tone: doorLockLevel(fields.doors_lock) },
  ];
  const presetValue = fields.wpn_preset_name
    ? formatReading(fields.wpn_preset_name)
    : weapons
      ? `${weapons.preset_index} · ${weapons.preset_name || "N/D"}`
      : "N/D";

  return (
    <div
      className={`view-stack actor-view quantum-view combat-view${scanning ? " scanning-view" : ""}`}
      data-view={variant}
    >
      <h1 className="sr-only">{scanning ? "Scanning" : "Combat"}</h1>
      <div className="actor-grid quantum-grid combat-grid">
        <Panel title="Intégrité du vaisseau" className="combat-integrity-panel" hideHeader>
          <div className="combat-annunciator-row" role="group" aria-label="Alertes HIT et Proximity">
            <AnnunciatorIndicator label="HIT" reading={fields.ann_hit} />
            <AnnunciatorIndicator label="PROXIMITY" reading={fields.ann_prox} />
          </div>
          <div className="combat-annunciator-row combat-annunciator-secondary" role="group" aria-label="Alertes MISL et RADR">
            <AnnunciatorIndicator label="MISL" reading={fields.ann_misl} />
            <AnnunciatorIndicator label="RADR" reading={fields.ann_radr} />
          </div>
          <div className="combat-shield-histogram" role="group" aria-label="Boucliers directionnels">
            <ShieldHistogram label="Avant" reading={fields.shield_front} />
            <ShieldHistogram label="Arrière" reading={fields.shield_back} />
            <ShieldHistogram label="Gauche" reading={fields.shield_left} />
            <ShieldHistogram label="Droit" reading={fields.shield_right} />
          </div>
        </Panel>
        <Panel title="FCS et aides de vol" className="combat-flight-panel" hideHeader>
          <dl className="field-list combat-field-list">
            {flightAids.map((item) => <InformationRow key={item.label} {...item} />)}
          </dl>
          <BoostStatus
            reserves={fields.boost_reserves}
            engaged={fields.boost_engaged}
            critical={fields.boost_critical}
          />
        </Panel>
        {scanning ? (
          <Panel title="Vol" className="scanning-flight-panel" hideHeader>
            <div className="scanning-instrument-grid" role="group" aria-label="Instruments de vol">
              {FLIGHT_INSTRUMENTS.map((instrument) => (
                <FlightInstrument
                  key={instrument.id}
                  {...instrument}
                  reading={fields[instrument.id]}
                />
              ))}
            </div>
          </Panel>
        ) : (
          <Panel title="Armes" className="combat-weapons-panel" hideHeader>
            <dl className="field-list combat-weapon-status">
              <InformationRow label="Armes amorcées" reading={fields.master_spooled} tone={spooledLevel(fields.master_spooled)} />
              <InformationRow label="Gimbal" reading={fields.wpn_gimbal} />
              <InformationRow label="Armes prêtes" reading={fields.wpn_ready_count} />
              <InformationRow label="Armes totales" reading={fields.wpn_total_count} />
              <InformationRow label="Preset" value={presetValue} />
            </dl>
            {weapons && weapons.weapons.length > 0 ? (
              <ul className="combat-weapon-list" aria-label="Armes individuelles" tabIndex={0}>
                {weapons.weapons.map((weapon, index) => (
                  <li key={`${weapon.name}-${index}`}>
                    <div className="combat-weapon-heading">
                      <strong>{weapon.name || `Arme ${index + 1}`}</strong>
                      <span className={`tag ${weapon.ready_to_fire ? "nominal" : "warning"}`}>
                        {weapon.ready_to_fire ? "Prête" : "Non prête"}
                      </span>
                    </div>
                    <div className="combat-weapon-meta">
                      <span className={weapon.powered ? "value-green" : "value-unknown"}>
                        {weapon.powered ? "Alimentée" : "Non alimentée"}
                      </span>
                      <span>{weapon.in_preset ? "Dans le preset" : "Hors preset"}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-state combat-empty-weapons">Aucune arme individuelle disponible.</p>
            )}
            <dl className="field-list combat-countermeasures">
              <InformationRow label="Decoys" reading={fields.wpn_decoys} />
              <InformationRow label="Noise" reading={fields.wpn_noise} />
            </dl>
          </Panel>
        )}
      </div>
    </div>
  );
}
