/**
 * screenModels.test.ts
 *
 * Behaviour of the screen models: presets, derived readouts, and the Aging Star
 * history (zone status over time, engulfment, tidal locking, the continuously
 * habitable zone).
 */

import { describe, expect, it } from "vitest";
import { AgingStarModel } from "../src/aging-star/model/AgingStarModel.js";
import { computeHistory, continuouslyHabitableZone } from "../src/aging-star/model/agingStarHistory.js";
import { zoneStatus } from "../src/common/model/habitableZone.js";
import { nearestTrack, sampleTrack } from "../src/common/model/stellarTracks.js";
import { EnergyBalanceModel } from "../src/energy-balance/model/EnergyBalanceModel.js";
import { EscapeModel, TOP_RADIUS } from "../src/escape/model/EscapeModel.js";
import { GreenhouseModel } from "../src/greenhouse/model/GreenhouseModel.js";
import { AU_M, SUN_RADIUS_M } from "../src/HabitabilityLabConstants.js";
import { ZoneEdgesModel } from "../src/zone-edges/model/ZoneEdgesModel.js";

describe("Energy Balance model", () => {
  it("settles Earth at 255 K and marks slider changes as custom", () => {
    const model = new EnergyBalanceModel();
    for (let i = 0; i < 600; i++) {
      model.step(0.1);
    }
    expect(model.temperatureProperty.value).toBeCloseTo(254.6, 0);
    expect(model.trendProperty.value).toBe("balanced");
    model.albedoProperty.value = 0.5;
    expect(model.presetProperty.value).toBe("custom");
    expect(model.measuredTemperatureProperty.value).toBeNull();
    model.presetProperty.value = "venus";
    expect(model.distanceProperty.value).toBe(0.723);
    expect(model.measuredTemperatureProperty.value).toBe(737);
  });
});

describe("Greenhouse model", () => {
  it("reproduces the presets' phases", () => {
    const model = new GreenhouseModel();
    expect(model.surfaceTemperatureProperty.value).toBeCloseTo(288, 0);
    expect(model.phaseProperty.value).toBe("liquid");
    model.presetProperty.value = "venus";
    expect(model.surfaceTemperatureProperty.value).toBeCloseTo(737, 0);
    expect(model.phaseProperty.value).toBe("vapour");
    model.presetProperty.value = "mars";
    expect(model.phaseProperty.value).toBe("ice");
    model.presetProperty.value = "earlyMars";
    expect(model.phaseProperty.value).toBe("ice");
    model.reset();
    expect(model.presetProperty.value).toBe("earth");
    expect(model.phaseProperty.value).toBe("liquid");
  });
});

describe("Zone Edges model", () => {
  it("starts on TRAPPIST-1 e in the conservative zone", () => {
    const model = new ZoneEdgesModel();
    expect(model.selectedPlanetProperty.value?.name).toBe("TRAPPIST-1 e");
    expect(model.selectedStatusProperty.value).toBe("conservative");
    expect(model.starLuminosityProperty.value).toBeCloseTo(0.00055, 4);
  });

  it("switches star with a planet and picks Earth for the Sun", () => {
    const model = new ZoneEdgesModel();
    model.selectByName("Kepler-452 b");
    expect(model.systemProperty.value.key).toBe("Kepler-452");
    model.systemProperty.value = ZoneEdgesModel.systemOf("TRAPPIST-1 b") ?? model.systemProperty.value;
    model.selectByName("Proxima Cen b");
    expect(model.selectedStatusProperty.value).toBe("conservative");
  });
});

/** An independent scan for the first age where `gap` is not negative, at 20 samples per table interval. */
function scanForContact(times: readonly number[], gap: (age: number) => number) {
  for (let i = 1; i < times.length; i++) {
    const start = times[i - 1] as number;
    const spacing = ((times[i] as number) - start) / 20;
    for (let j = 1; j <= 20; j++) {
      if (gap(start + j * spacing) >= 0) {
        return { firstContact: start + j * spacing, spacing: spacing };
      }
    }
  }
  return { firstContact: Number.POSITIVE_INFINITY, spacing: 0 };
}

describe("Aging Star", () => {
  it("stops crediting time at the interpolated conservative-zone exit, including after seeking and reset", () => {
    const model = new AgingStarModel();
    model.setAge(5500);
    expect(model.statusProperty.value).toBe("conservative");
    expect(model.timeInZoneProperty.value).toBeCloseTo(5500, 6);
    model.setAge(5600);
    expect(model.statusProperty.value).toBe("optimisticInner");
    const residence = model.timeInZoneProperty.value;
    expect(residence).toBeCloseTo(5561.4, 0);
    model.setAge(5700);
    expect(model.timeInZoneProperty.value).toBe(residence);
    model.setAge(10000);
    expect(model.timeInZoneProperty.value).toBe(residence);
    model.setAge(5000);
    expect(model.timeInZoneProperty.value).toBeCloseTo(5000, 6);
    model.reset();
    expect(model.timeInZoneProperty.value).toBe(0);
  });

  it("resolves both conservative-zone edges inside a single interval, including re-entry", () => {
    const base = nearestTrack(1);
    const track = {
      ...base,
      dataTable: [
        { time: 0, mass: 1, logLum: -1, logTemp: Math.log10(5772), logRadius: -3 },
        { time: 1000, mass: 0.01, logLum: 3, logTemp: Math.log10(5772), logRadius: -3 },
      ],
    };
    const history = computeHistory(track, 1);
    expect(history.rows[0]?.status).toBe("tooCold");
    expect(history.rows.at(-1)?.status).toBe("tooCold");
    expect(history.rows.filter((row) => row.status === "conservative")).toHaveLength(2);
    // An independent midpoint quadrature includes widening orbits and both visits to the zone.
    let referenceTime = 0;
    const dt = 0.01;
    for (let age = dt / 2; age < 1000; age += dt) {
      const star = sampleTrack(track, age);
      if (zoneStatus(star.luminosity * star.mass ** 2, star.temperature) === "conservative") {
        referenceTime += dt;
      }
    }
    expect(Math.abs((history.timeInZone.at(-1) ?? 0) - referenceTime)).toBeLessThan(2 * dt);
  });

  it("keeps Earth in the conservative zone until about 1 Gyr from now, and never engulfs it", () => {
    const sun = nearestTrack(1);
    const history = computeHistory(sun, 1);
    const leaves = history.rows.find((row) => row.star.ageMyr > 4600 && row.status !== "conservative");
    expect(leaves?.star.ageMyr).toBeGreaterThan(5100);
    expect(leaves?.star.ageMyr).toBeLessThan(6600);
    expect(history.engulfAge).toBe(Number.POSITIVE_INFINITY);
    expect(history.lockAge).toBe(Number.POSITIVE_INFINITY);
  });

  it("engulfs a close planet in the giant phase", () => {
    const history = computeHistory(nearestTrack(1), 0.3);
    expect(history.engulfAge).toBeGreaterThan(10000);
    expect(history.engulfAge).toBeLessThan(12100);
  });

  it("marks engulfment when the star's surface reaches the planet, not at the next table row", () => {
    const AU_PER_SUN_RADIUS = SUN_RADIUS_M / AU_M;
    for (const mass of [0.3, 1, 2.5]) {
      const track = nearestTrack(mass);
      for (const distance of [0.02, 0.05, 0.1, 0.3, 0.6]) {
        const gap = (age: number): number => {
          const star = sampleTrack(track, age);
          return star.radius * AU_PER_SUN_RADIUS - (distance * track.mass) / star.mass;
        };
        const { firstContact, spacing } = scanForContact(
          track.dataTable.map((row) => row.time),
          gap,
        );
        const { engulfAge, rows } = computeHistory(track, distance);
        const label = `${mass} solar masses, ${distance} AU`;
        if (firstContact === Number.POSITIVE_INFINITY) {
          expect(engulfAge, label).toBe(Number.POSITIVE_INFINITY);
        } else {
          expect(Math.abs(engulfAge - firstContact), label).toBeLessThanOrEqual(1.01 * spacing);
          expect(gap(engulfAge), label).toBeGreaterThanOrEqual(0);
          expect(gap(engulfAge), label).toBeLessThan(1e-6);
          expect(
            rows.some((row) => row.star.ageMyr === engulfAge),
            label,
          ).toBe(true);
        }
      }
    }
  });

  it("flags the core collapse of heavy stars and only of those", () => {
    const model = new AgingStarModel();
    for (const [mass, stage, collapsed] of [
      [1, "whiteDwarf", false],
      [8, "neutronStar", true],
      [30, "blackHole", true],
    ] as const) {
      model.trackMassProperty.value = mass;
      expect(model.coreCollapsedProperty.value).toBe(false);
      model.setAge(Number.POSITIVE_INFINITY);
      expect(model.stageProperty.value).toBe(stage);
      expect(model.coreCollapsedProperty.value).toBe(collapsed);
    }
  });

  it("gives Earth's distance a continuously habitable zone for the last 4 Gyr today", () => {
    const sun = nearestTrack(1);
    const history = computeHistory(sun, 1);
    const chz = continuouslyHabitableZone(history, sun, 4600, 4000);
    expect(chz).not.toBeNull();
    expect(chz?.inner).toBeLessThan(1);
    expect(chz?.outer).toBeGreaterThan(1);
    expect(continuouslyHabitableZone(history, sun, 1000, 4000)).toBeNull();
  });

  it("resolves red-dwarf locking before the first stellar-track sample", () => {
    const history = computeHistory(nearestTrack(0.3), 0.16);
    expect(history.lockAge).toBeCloseTo(13.67477, 4);
    const model = new AgingStarModel();
    model.presetProperty.value = "redDwarf";
    model.setAge(10);
    expect(model.lockedProperty.value).toBe(false);
    model.setAge(20);
    expect(model.lockedProperty.value).toBe(true);
  });

  it("keeps age in the late-stage window after changing stellar mass or preset", () => {
    const model = new AgingStarModel();
    model.zoomLateProperty.value = true;
    for (const mass of [0.3, 2, 1]) {
      model.trackMassProperty.value = mass;
      expect(model.ageProperty.value).toBe(model.windowProperty.value.min);
      expect(model.windowProperty.value.contains(model.ageProperty.value)).toBe(true);
    }
    model.presetProperty.value = "redDwarf";
    expect(model.ageProperty.value).toBe(model.windowProperty.value.min);
    model.reset();
    expect(model.ageProperty.value).toBe(0);
  });

  it("plays to the end of the window and stops", () => {
    const model = new AgingStarModel();
    model.timer.isPlayingProperty.value = true;
    for (let i = 0; i < 500; i++) {
      model.step(0.1);
    }
    expect(model.timer.isPlayingProperty.value).toBe(false);
    expect(model.ageProperty.value).toBeCloseTo(model.windowProperty.value.max, 6);
    expect(model.stageProperty.value).toBe("whiteDwarf");
  });

  it("applies presets and resets the age when the star changes", () => {
    const model = new AgingStarModel();
    model.setAge(3000);
    model.presetProperty.value = "redDwarf";
    expect(model.trackProperty.value.mass).toBe(0.3);
    expect(model.ageProperty.value).toBe(0);
    expect(model.statusProperty.value).toBe("conservative");
    model.distanceProperty.value = 0.2;
    expect(model.presetProperty.value).toBe("custom");
  });
});

describe("Escape model", () => {
  it("keeps Earth's air and loses the Moon's", () => {
    const model = new EscapeModel();
    expect(model.retainedProperty.value).toBe(true);
    expect(model.retainedGasesProperty.value).toEqual(["h2o", "n2", "o2", "co2"]);
    model.presetProperty.value = "moon";
    model.gasProperty.value = "h2";
    expect(model.retainedProperty.value).toBe(false);
    expect(10 ** model.log10EscapingFractionProperty.value).toBeCloseTo(0.139, 2);
    model.temperatureProperty.value = 300;
    expect(model.presetProperty.value).toBe("custom");
  });

  it("lets fast molecules escape and keeps slow ones bound", () => {
    const model = new EscapeModel();
    model.presetProperty.value = "moon";
    model.gasProperty.value = "h2";
    for (let i = 0; i < 200; i++) {
      model.step(0.05);
    }
    expect(model.escapedCountProperty.value).toBeGreaterThan(0);
    for (const molecule of model.molecules) {
      expect(molecule.r).toBeGreaterThanOrEqual(0.99);
    }
    model.reset();
    for (let i = 0; i < 200; i++) {
      model.step(0.05);
    }
    expect(model.escapedCountProperty.value).toBe(0);
  });

  it("keeps the escape rate steady over several minutes", () => {
    const model = new EscapeModel();
    model.presetProperty.value = "moon";
    model.gasProperty.value = "h2";
    const escapesIn = (seconds: number): number => {
      const before = model.escapedCountProperty.value;
      for (let i = 0; i < seconds * 20; i++) {
        model.step(0.05);
      }
      return model.escapedCountProperty.value - before;
    };
    escapesIn(10);
    const early = escapesIn(60);
    escapesIn(170);
    const late = escapesIn(60);
    expect(early).toBeGreaterThan(100);
    expect(late / early).toBeGreaterThan(0.7);
    expect(late / early).toBeLessThan(1.4);
    expect(model.molecules.filter((molecule) => molecule.r > TOP_RADIUS + 0.05)).toHaveLength(0);
  });

  it("stops the molecules while paused, but still steps them", () => {
    const model = new EscapeModel();
    model.timer.isPlayingProperty.value = false;
    const before = model.molecules.map((molecule) => molecule.r);
    model.step(0.1);
    expect(model.molecules.map((molecule) => molecule.r)).toEqual(before);
    model.advance(0.1);
    expect(model.molecules.map((molecule) => molecule.r)).not.toEqual(before);
    model.reset();
    expect(model.timer.isPlayingProperty.value).toBe(true);
  });
});
