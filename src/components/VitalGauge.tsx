import { vitalLevel } from "../services/vitals";
import type { FieldReading } from "../types";
import { Gauge } from "./Gauge";

interface VitalGaugeProps {
  label: string;
  reading?: FieldReading;
  size?: number;
  compact?: boolean;
}

export function VitalGauge(props: VitalGaugeProps) {
  return <Gauge {...props} color={vitalLevel(props.reading?.ratio)} />;
}
