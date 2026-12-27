import type { ActorFieldLevel } from "../services/danger";
import { formatReading } from "../services/format";
import type { FieldReading as FieldReadingType } from "../types";

interface FieldRowProps {
  label: string;
  reading?: FieldReadingType;
  value?: string;
  tone?: ActorFieldLevel | "nominal" | "warning" | "critical";
  title?: string;
}

export function FieldRow({ label, reading, value, tone = "nominal", title }: FieldRowProps) {
  return (
    <div className="field-row">
      <dt>{label}</dt>
      <dd className={`value-${tone}`} data-tone={tone} title={title}>{value ?? formatReading(reading)}</dd>
    </div>
  );
}
