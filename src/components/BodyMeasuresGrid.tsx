import type { FieldReading, MonitoringSnapshot } from "../types";
import { MeasureCard } from "./MeasureCard";

function drugLabel(reading: FieldReading | undefined): string {
  const level = reading?.value;
  return typeof level === "number" && Number.isFinite(level)
    ? `Drug level · niveau ${level}`
    : "Drug level";
}

export function BodyMeasuresGrid({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const fields = snapshot.fields;
  const cards = [
    { fieldId: "heart_rate", label: "Fréquence cardiaque", icon: "heart", reading: fields.heart_rate },
    { fieldId: "body_temp", label: "Température corporelle", icon: "temperature", reading: fields.body_temp },
    { fieldId: "intoxication", label: drugLabel(fields.intoxication), icon: "drug", reading: fields.intoxication },
  ] as const;

  return (
    <ul className="environment-card-grid body-card-grid" aria-label="Mesures corporelles">
      {cards.map((card) => <MeasureCard key={card.fieldId} {...card} />)}
    </ul>
  );
}
