import { describe, expect, it } from "vitest";
import type { FieldReading } from "../types";
import { annunciatorFlashing, annunciatorLevel, boostRatioLevel, combatRatioLevel, doorLockLevel, doorOpenLevel, flightSwitchLevel, integrityRatioLevel, spooledLevel, vehicleFlightLevel } from "./combat";

function reading(text: string, on: boolean | null = null): FieldReading {
  return {
    label: text,
    long_label: null,
    kind: "enum",
    text,
    bare: text,
    unit: null,
    value: null,
    max: null,
    ratio: null,
    on,
    level: null,
  };
}

function boolReading(text: string, on: boolean | null): FieldReading {
  return { ...reading(text, on), kind: "bool" };
}

function ratio(ratio: number | null, level: FieldReading["level"] = null): FieldReading {
  return { ...reading(ratio === null ? "N/D" : `${ratio * 100} %`), ratio, level };
}

describe("voyants HIT, Proximity, MISL et RADR", () => {
  it.each(["NOMINAL", "OFF"])("affiche %s en bleu", (text) => {
    expect(annunciatorLevel(reading(text))).toBe("blue");
  });

  it.each(["MINOR ON", "MINOR FLASHING"])("affiche %s en jaune", (text) => {
    expect(annunciatorLevel(reading(text))).toBe("yellow");
  });

  it.each(["MAJOR ON", "MAJOR FLASHING"])("affiche %s en rouge", (text) => {
    expect(annunciatorLevel(reading(text))).toBe("red");
  });

  it("distingue les états fixes des états clignotants", () => {
    expect(annunciatorFlashing(reading("NOMINAL"))).toBe(false);
    expect(annunciatorFlashing(reading("MINOR ON"))).toBe(false);
    expect(annunciatorFlashing(reading("MINOR FLASHING"))).toBe(true);
    expect(annunciatorFlashing(reading("MAJOR ON"))).toBe(false);
    expect(annunciatorFlashing(reading("MAJOR FLASHING"))).toBe(true);
    expect(annunciatorFlashing(undefined)).toBe(false);
  });

  it("accepte les noms SDK complets", () => {
    const minor = reading("ANNUNCIATOR_STATE_MINOR_FLASHING");
    expect(annunciatorLevel(minor)).toBe("yellow");
    expect(annunciatorFlashing(minor)).toBe(true);
    expect(annunciatorLevel(reading("ANNUNCIATOR_STATE_NOMINAL"))).toBe("blue");
  });

  it("laisse les états inconnus ou absents en gris", () => {
    expect(annunciatorLevel(undefined)).toBe("unknown");
    expect(annunciatorLevel(reading("UNKNOWN"))).toBe("unknown");
    expect(annunciatorLevel(reading("UNSPECIFIED"))).toBe("unknown");
    expect(annunciatorLevel(reading("ANNUNCIATOR_STATE_UNSPECIFIED"))).toBe("unknown");
    expect(annunciatorLevel(reading("N/A"))).toBe("unknown");
    expect(annunciatorLevel(reading("ETAT INATTENDU"))).toBe("unknown");
  });

  it("accepte un booléen uniquement lorsque le texte est absent", () => {
    expect(annunciatorLevel(reading("", true))).toBe("red");
    expect(annunciatorLevel(reading("", false))).toBe("blue");
    expect(annunciatorLevel(reading("UNKNOWN", false))).toBe("unknown");
  });
});

describe("état des armes amorcées", () => {
  it("distingue READY, SPOOLING et les données absentes", () => {
    expect(spooledLevel(reading("READY", true))).toBe("green");
    expect(spooledLevel(reading("SPOOLING", false))).toBe("yellow");
    expect(spooledLevel(reading("UNKNOWN"))).toBe("unknown");
    expect(spooledLevel(undefined)).toBe("unknown");
  });
});

describe("couleurs des ratios de combat", () => {
  it("conserve les seuils critiques, warning et nominaux", () => {
    expect(combatRatioLevel(ratio(0.1))).toBe("critical");
    expect(combatRatioLevel(ratio(0.25))).toBe("warning");
    expect(combatRatioLevel(ratio(0.2501))).toBe("nominal");
    expect(combatRatioLevel(ratio(0.8, "critical"))).toBe("critical");
    expect(combatRatioLevel(ratio(0.8, "danger"))).toBe("warning");
    expect(combatRatioLevel(ratio(null))).toBe("unknown");
    expect(combatRatioLevel(undefined)).toBe("unknown");
  });
});

describe("couleurs des jauges Coque et Boucliers globaux", () => {
  it("applique les seuils bleu, jaune, orange et rouge", () => {
    expect(integrityRatioLevel(ratio(1))).toBe("blue");
    expect(integrityRatioLevel(ratio(0.9001))).toBe("blue");
    expect(integrityRatioLevel(ratio(0.9))).toBe("yellow");
    expect(integrityRatioLevel(ratio(0.5))).toBe("yellow");
    expect(integrityRatioLevel(ratio(0.4999))).toBe("orange");
    expect(integrityRatioLevel(ratio(0.3))).toBe("orange");
    expect(integrityRatioLevel(ratio(0.2999))).toBe("red");
    expect(integrityRatioLevel(ratio(null))).toBe("unknown");
    expect(integrityRatioLevel(undefined)).toBe("unknown");
  });
});

describe("couleurs VehicleFlightState", () => {
  it("distingue LND en ambre et AIR en vert", () => {
    expect(vehicleFlightLevel(boolReading("LND", true))).toBe("yellow");
    expect(vehicleFlightLevel(boolReading("AIR", false))).toBe("green");
    expect(vehicleFlightLevel(boolReading("", true))).toBe("yellow");
    expect(vehicleFlightLevel(boolReading("", false))).toBe("green");
    expect(vehicleFlightLevel(boolReading("", null))).toBe("unknown");
  });

  it("couleur les états de déploiement selon leur statut", () => {
    expect(vehicleFlightLevel(reading("DEPLOYED"))).toBe("green");
    expect(vehicleFlightLevel(reading("DEPLOYING"))).toBe("yellow");
    expect(vehicleFlightLevel(reading("RETRACTING"))).toBe("yellow");
    expect(vehicleFlightLevel(reading("RETRACTED"))).toBe("gray");
  });

  it("accepte les noms SDK complets et conserve les inconnus en gris", () => {
    expect(vehicleFlightLevel(reading("VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED"))).toBe("green");
    expect(vehicleFlightLevel(reading("VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING"))).toBe("yellow");
    expect(vehicleFlightLevel(reading("UNKNOWN"))).toBe("unknown");
    expect(vehicleFlightLevel(reading("UNSPECIFIED"))).toBe("unknown");
    expect(vehicleFlightLevel(reading("ETAT INATTENDU"))).toBe("unknown");
    expect(vehicleFlightLevel(undefined)).toBe("unknown");
  });
});

describe("couleurs de la carte centrale Combat et Scanning", () => {
  it("colore ON et OFF, y compris les libellés localisés", () => {
    expect(flightSwitchLevel(boolReading("ON", true))).toBe("green");
    expect(flightSwitchLevel(boolReading("OFF", false))).toBe("red");
    expect(flightSwitchLevel(boolReading("Oui", true))).toBe("green");
    expect(flightSwitchLevel(boolReading("Non", false))).toBe("red");
    expect(flightSwitchLevel(boolReading("", true))).toBe("green");
    expect(flightSwitchLevel(boolReading("", false))).toBe("red");
  });

  it("laisse les autres valeurs et les données absentes en gris", () => {
    for (const text of ["SCM", "N/I", "N/D", "UNKNOWN", "ENGAGED"]) {
      expect(flightSwitchLevel(reading(text))).toBe("unknown");
    }
    expect(flightSwitchLevel(boolReading("UNKNOWN", false))).toBe("unknown");
    expect(flightSwitchLevel(undefined)).toBe("unknown");
  });

  it("colore les portes et le verrouillage dans les deux sens", () => {
    expect(doorOpenLevel(reading("CLOSED"))).toBe("green");
    expect(doorOpenLevel(reading("OPENED"))).toBe("red");
    expect(doorOpenLevel(reading("DOOR_OPEN_STATE_CLOSED"))).toBe("green");
    expect(doorOpenLevel(reading("DOOR_OPEN_STATE_OPENED"))).toBe("red");
    expect(doorLockLevel(reading("LOCKED"))).toBe("green");
    expect(doorLockLevel(reading("UNLOCKED"))).toBe("red");
    expect(doorLockLevel(reading("DOOR_LOCK_STATE_LOCKED"))).toBe("green");
    expect(doorLockLevel(reading("DOOR_LOCK_STATE_UNLOCKED"))).toBe("red");
  });

  it("laisse les états de portes inconnus ou absents en gris", () => {
    expect(doorOpenLevel(reading("DOOR_OPEN_STATE_UNSPECIFIED"))).toBe("unknown");
    expect(doorOpenLevel(reading("UNKNOWN"))).toBe("unknown");
    expect(doorOpenLevel(undefined)).toBe("unknown");
    expect(doorLockLevel(reading("DOOR_LOCK_STATE_UNSPECIFIED"))).toBe("unknown");
    expect(doorLockLevel(reading("UNKNOWN"))).toBe("unknown");
    expect(doorLockLevel(undefined)).toBe("unknown");
  });
});

describe("couleur des réserves de boost", () => {
  it("conserve les seuils techniques et force le rouge lorsque critical est actif", () => {
    expect(boostRatioLevel(ratio(1), reading("NO", false))).toBe("blue");
    expect(boostRatioLevel(ratio(0.75), reading("NO", false))).toBe("yellow");
    expect(boostRatioLevel(ratio(0.4), reading("NO", false))).toBe("orange");
    expect(boostRatioLevel(ratio(0.2), reading("NO", false))).toBe("red");
    expect(boostRatioLevel(ratio(1), reading("CRITICAL", true))).toBe("red");
    expect(boostRatioLevel(undefined, reading("CRITICAL", true))).toBe("red");
    expect(boostRatioLevel(undefined, reading("NO", false))).toBe("unknown");
  });
});
