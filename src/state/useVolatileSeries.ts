import { useEffect, useRef, useState } from "react";
import type { MonitoringSnapshot } from "../types";
import {
  appendPoint,
  readingPointValue,
  sequenceRegressed,
  TRACKED_SERIES,
  type SeriesPoint,
} from "./series";

type SeriesState = Record<string, SeriesPoint[]>;

export function useVolatileSeries(snapshot: MonitoringSnapshot | null): SeriesState {
  const [series, setSeries] = useState<SeriesState>({});
  const seriesRef = useRef<SeriesState>({});
  const previous = useRef<{ sequence: number | null; connected: boolean }>({
    sequence: null,
    connected: false,
  });

  useEffect(() => {
    const sequence = snapshot?.frame_sequence ?? null;
    const connected = snapshot?.connection === "CONNECTED"
      && snapshot.freshness === "FRESH"
      && sequence !== null;
    const reset = !connected
      || !previous.current.connected
      || sequenceRegressed(previous.current.sequence, sequence);

    if (reset) {
      if (Object.keys(seriesRef.current).length > 0) {
        seriesRef.current = {};
        setSeries({});
      }
      previous.current = { sequence: connected ? sequence : null, connected };
      return;
    }

    if (!snapshot || previous.current.sequence === sequence) return;

    const now = Date.now();
    const next: SeriesState = { ...seriesRef.current };
    for (const definition of TRACKED_SERIES) {
      const value = readingPointValue(snapshot.fields[definition.id], definition.kind);
      if (value === null) continue;
      next[definition.id] = appendPoint(next[definition.id] ?? [], { t: now, value }, now);
    }
    seriesRef.current = next;
    previous.current = { sequence, connected: true };
    setSeries(next);
  }, [snapshot]);

  return series;
}
