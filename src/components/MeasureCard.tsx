import type { ReactNode } from "react";
import { actorFieldLevel, DANGER_LEVEL_LABELS, type ActorFieldId } from "../services/danger";
import { formatReading } from "../services/format";
import type { FieldReading } from "../types";

export type MeasureIconKind =
  | "radiation"
  | "temperature"
  | "lungs"
  | "pressure"
  | "gravity"
  | "density"
  | "heart"
  | "drug";

function iconContent(kind: MeasureIconKind): ReactNode {
  switch (kind) {
    case "radiation":
      return (
        <>
          <circle cx="24" cy="24" r="3.5" fill="currentColor" stroke="none" />
          <path d="M21.5 19.5 15 8.2a17 17 0 0 1 18 0l-6.5 11.3Z" fill="currentColor" stroke="none" />
          <path d="m28 26 11.3 6.5a17 17 0 0 1-9 15l-6-11.3Z" fill="currentColor" stroke="none" />
          <path d="m20 26-11.3 6.5a17 17 0 0 0 9 15l6-11.3Z" fill="currentColor" stroke="none" />
        </>
      );
    case "temperature":
      return (
        <>
          <path d="M20 27V10a4 4 0 0 1 8 0v17a7 7 0 1 1-8 0Z" />
          <path d="M24 14v16M31 14h7M31 20h5" />
          <circle cx="24" cy="34" r="3" fill="currentColor" stroke="none" />
        </>
      );
    case "lungs":
      return (
        <>
          <path d="M22 10v12c0 4-2 6-5 8l-5 3c-3 2-5 0-5-3V20c0-4 2-7 5-7h4c3 0 4 2 4 5Z" />
          <path d="M26 10v12c0 4 2 6 5 8l5 3c3 2 5 0 5-3V20c0-4-2-7-5-7h-4c-3 0-4 2-4 5Z" />
          <path d="M24 7v12M18 17l-5 5M30 17l5 5" />
        </>
      );
    case "pressure":
      return (
        <>
          <rect x="19" y="19" width="10" height="10" rx="2" />
          <path d="M24 5v10M24 43V33M5 24h10M43 24H33" />
          <path d="m19 10 5-5 5 5M19 38l5 5 5-5M10 19l-5 5 5 5M38 19l5 5-5 5" />
        </>
      );
    case "gravity":
      return (
        <>
          <circle cx="29" cy="8" r="3" fill="currentColor" stroke="none" />
          <path d="M29 13v12M29 16 18 20M29 16l10 4M29 25l-7 10M29 25l7 10M17 39h25" />
          <path d="M10 19v13M6 28l4 4 4-4" />
        </>
      );
    case "density":
      return <path d="M6 17h25c5 0 5-7 0-7-3 0-4 2-4 4M6 24h32c5 0 5 7 0 7-3 0-4-2-4-4M6 31h18" />;
    case "heart":
      return (
        <>
          <path d="M24 41S7 31 7 19C7 10 18 7 24 15c6-8 17-5 17 4 0 12-17 22-17 22Z" />
          <path d="M9 24h8l3-7 5 14 3-7h11" />
        </>
      );
    case "drug":
      return (
        <>
          <rect x="14" y="5" width="20" height="38" rx="10" />
          <path d="M14 24h20M24 5v19" />
        </>
      );
  }
}

function MeasureIcon({ kind }: { kind: MeasureIconKind }) {
  return (
    <svg
      className="environment-card-icon"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {iconContent(kind)}
    </svg>
  );
}

export interface MeasureCardProps {
  fieldId: ActorFieldId;
  label: string;
  icon: MeasureIconKind;
  reading: FieldReading | undefined;
}

export function MeasureCard({ fieldId, label, icon, reading }: MeasureCardProps) {
  const level = actorFieldLevel(fieldId, reading);
  const safe = fieldId === "breathable" && level === "green";
  const value = safe ? "SAFE" : formatReading(reading);
  const dangerLabel = DANGER_LEVEL_LABELS[level];
  return (
    <li
      className={`environment-card environment-card-${level}`}
      data-danger-level={level}
      aria-label={`${label} : ${value} — ${dangerLabel}`}
      title={`${label} : ${value}`}
    >
      <div className="environment-card-visual">
        <svg className="environment-card-arc" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <circle
            className="environment-card-arc-track"
            cx="50"
            cy="50"
            r="44"
            pathLength="100"
            strokeDasharray="74 26"
            transform="rotate(135 50 50)"
          />
          <circle
            className="environment-card-arc-value"
            cx="50"
            cy="50"
            r="38"
            pathLength="100"
            strokeDasharray="74 26"
            transform="rotate(135 50 50)"
          />
        </svg>
        <MeasureIcon kind={icon} />
      </div>
      <strong>{value}</strong>
      <span>{label}</span>
    </li>
  );
}
