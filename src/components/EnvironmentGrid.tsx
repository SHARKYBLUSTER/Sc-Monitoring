import type { MonitoringSnapshot } from "../types";
import { MeasureCard } from "./MeasureCard";

export function EnvironmentGrid({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const fields = snapshot.fields;
  const cards = [
    { fieldId: "ambient_radiation", label: "Radiation ambiante", icon: "radiation", reading: fields.ambient_radiation },
    { fieldId: "ext_temp", label: "Température externe", icon: "temperature", reading: fields.ext_temp },
    { fieldId: "breathable", label: "Atmosphère respirable", icon: "lungs", reading: fields.breathable },
    { fieldId: "pressure", label: "Pression", icon: "pressure", reading: fields.pressure },
    { fieldId: "gravity", label: "Gravité", icon: "gravity", reading: fields.gravity },
    { fieldId: "atmo_density", label: "Densité atmosphérique", icon: "density", reading: fields.atmo_density },
  ] as const;
  return (
    <ul className="environment-card-grid" aria-label="Mesures environnementales">
      {cards.map((card) => <MeasureCard key={card.fieldId} {...card} />)}
    </ul>
  );
}
