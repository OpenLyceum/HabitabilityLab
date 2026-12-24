import { Property } from "scenerystack/axon";
import { type Node, Path } from "scenerystack/scenery";
import { expect, it } from "vitest";
import { AgingStarModel } from "../src/aging-star/model/AgingStarModel.js";
import { AgingStarScreenView } from "../src/aging-star/view/AgingStarScreenView.js";
import { agingStarSituation, describeAgingStarChange } from "../src/aging-star/view/agingStarResponses.js";
import { TimelineNode } from "../src/aging-star/view/TimelineNode.js";
import { HabitabilityLabPanel } from "../src/common/HabitabilityLabPanel.js";
import { TRACK_MASSES } from "../src/common/model/stellarTracks.js";
import { ChartFrameNode } from "../src/common/view/ChartFrameNode.js";
import { createLogarithmicProxy, createNumberControl } from "../src/common/view/controls.js";
import { EnergyBalanceModel } from "../src/energy-balance/model/EnergyBalanceModel.js";
import { EnergySpaceNode } from "../src/energy-balance/view/EnergySpaceNode.js";
import { TemperatureHistoryNode } from "../src/energy-balance/view/TemperatureHistoryNode.js";
import { EscapeModel } from "../src/escape/model/EscapeModel.js";
import { EscapeScreenView } from "../src/escape/view/EscapeScreenView.js";
import { ShorelineNode } from "../src/escape/view/ShorelineNode.js";
import {
  ALBEDO_RANGE,
  ENERGY_DISTANCE_RANGE,
  HISTORY_YEARS,
  LUMINOSITY_RANGE,
  TEMPERATURE_DISPLAY_RANGE,
} from "../src/HabitabilityLabConstants.js";
import { StringManager } from "../src/i18n/StringManager.js";
import { HabitabilityLabPreferencesModel } from "../src/preferences/HabitabilityLabPreferencesModel.js";
import { ZoneEdgesModel } from "../src/zone-edges/model/ZoneEdgesModel.js";
import { ZoneEdgesScreenView } from "../src/zone-edges/view/ZoneEdgesScreenView.js";
import { ZoneSystemViewNode } from "../src/zone-edges/view/ZoneSystemViewNode.js";
import { forceGC } from "./helpers/memoryLeak.js";

it("collects replaced timeline milestones while their localized string remains live", async () => {
  const model = new AgingStarModel();
  const timeline = new TimelineNode(model, 400, 200);
  const chart = timeline.children[0];
  if (!(chart instanceof ChartFrameNode)) {
    throw new Error("Timeline chart missing");
  }
  const markers = chart.overlayLayer.children[1];
  if (!markers) {
    throw new Error("Milestone layer missing");
  }
  // Capture the old labels without keeping strong references to them in this test's frame.
  const oldLabels = (): WeakRef<object>[] =>
    markers.children.map((marker) => {
      const text = marker.children[1];
      if (!text) {
        throw new Error("Milestone label missing");
      }
      return new WeakRef(text);
    });
  const labels = oldLabels();
  const strings = StringManager.getInstance().getAgingStarStrings();
  for (let i = 0; i < 20; i++) {
    model.zoomLateProperty.value = !model.zoomLateProperty.value;
    model.distanceProperty.value = i % 2 === 0 ? 0.3 : 1;
  }
  await forceGC(labels);
  expect(labels.every((label) => label.deref() === undefined)).toBe(true);
  // Keep both the source and owner alive until after GC; disposing them would mask the leak.
  expect(strings.msEndStringProperty.value.length).toBeGreaterThan(0);
  expect(timeline.isDisposed).toBe(false);
});

it("draws the zoomed luminosity curve across the whole window", () => {
  const model = new AgingStarModel();
  const timeline = new TimelineNode(model, 400, 200);
  const chart = timeline.children[0];
  if (!(chart instanceof ChartFrameNode)) {
    throw new Error("Timeline chart missing");
  }
  const curve = chart.plotLayer.children[0];
  if (!(curve instanceof Path)) {
    throw new Error("Luminosity curve missing");
  }
  model.zoomLateProperty.value = true;
  for (const mass of TRACK_MASSES) {
    model.trackMassProperty.value = mass;
    expect(curve.shape?.bounds.minX, `${mass}`).toBeCloseTo(0, 3);
    expect(curve.shape?.bounds.maxX, `${mass}`).toBeCloseTo(400, 3);
  }
});

it("keeps the charts clear of the control panels", () => {
  const preferences = new HabitabilityLabPreferencesModel();
  const panelLeft = (view: Node): number =>
    Math.max(...view.children.filter((child) => child instanceof HabitabilityLabPanel).map((child) => child.left));
  const only = <T extends Node>(nodes: readonly Node[], type: new (...args: never[]) => T): T => {
    const found = nodes.find((node) => node instanceof type);
    if (!found) {
      throw new Error(`${type.name} missing`);
    }
    return found as T;
  };
  /** Right edge of the plot rectangle itself, in the view's coordinates. */
  const plotRight = (node: Node, chart: ChartFrameNode): number => node.x + chart.viewWidth;

  const agingStar = new AgingStarScreenView(new AgingStarModel());
  const timeline = only(agingStar.children, TimelineNode);
  expect(plotRight(timeline, only(timeline.children, ChartFrameNode))).toBeLessThan(panelLeft(agingStar));

  const escapeView = new EscapeScreenView(new EscapeModel(), preferences);
  const shoreline = only(
    escapeView.children.flatMap((child) => child.children),
    ShorelineNode,
  );
  expect(plotRight(shoreline, only(shoreline.children, ChartFrameNode))).toBeLessThan(panelLeft(escapeView));

  const zoneEdges = new ZoneEdgesScreenView(new ZoneEdgesModel(), preferences);
  expect(only(zoneEdges.children, ZoneSystemViewNode).right).toBeLessThan(panelLeft(zoneEdges));
});

it("moves a log slider with every small step, matching the readout, and resets both", () => {
  const model = new EnergyBalanceModel();
  const slider = createLogarithmicProxy(model.luminosityProperty, LUMINOSITY_RANGE, 3);
  let previous = model.luminosityProperty.value;
  for (let i = 0; i < 40; i++) {
    slider.value += 0.02;
    expect(model.luminosityProperty.value).toBeGreaterThan(previous);
    expect(slider.value).toBeCloseTo(Math.log10(model.luminosityProperty.value), 10);
    previous = model.luminosityProperty.value;
  }
  model.reset();
  expect(slider.value).toBe(0);
  // A nudge too small to change the rounded value does not leave the slider displaced.
  slider.value = 0.001;
  expect(model.luminosityProperty.value).toBe(1);
  expect(slider.value).toBe(0);
});

it("gives sliders value text without markup", () => {
  const units = StringManager.getInstance().getUnitStrings();
  const model = new EnergyBalanceModel();
  const control = createNumberControl(new Property("Star brightness"), model.luminosityProperty, LUMINOSITY_RANGE, {
    logarithmic: true,
    unitsProperty: units.solarLuminosityStringProperty,
    spokenUnitsProperty: units.spoken.solarLuminosityStringProperty,
  });
  const valueText = (node: Node): unknown =>
    node.getPDOMAttributes().find((attribute) => attribute.attribute === "aria-valuetext")?.value;
  model.luminosityProperty.value = 1.6;
  expect(valueText(control.slider)).toBe("1.6 times the Sun's luminosity");

  const { planetNode } = new EnergySpaceNode(model, 600, 215);
  model.distanceProperty.value = 1.26;
  expect(valueText(planetNode)).toBe("1.26 astronomical units");

  const agingStar = new AgingStarModel();
  const { cursorNode } = new TimelineNode(agingStar, 400, 200);
  agingStar.setAge(4600);
  expect(valueText(cursorNode)).toBe("4.6 billion years");
  agingStar.setAge(250);
  expect(valueText(cursorNode)).toBe("250 million years");
});

it("announces what changed for the aging star and stops describing a swallowed planet", () => {
  const model = new AgingStarModel();
  model.distanceProperty.value = 0.3;
  const young = agingStarSituation(model);
  expect(describeAgingStarChange(young, young)).toBeNull();
  model.setAge(model.historyProperty.value.engulfAge);
  const swallowed = agingStarSituation(model);
  const response = describeAgingStarChange(young, swallowed) ?? "";
  expect(response).toMatch(/^Stage: .+\. The star has swallowed the planet\.$/);
  expect(describeAgingStarChange(swallowed, { ...swallowed, status: "tooCold", locked: true })).toBeNull();

  model.reset();
  const earthYoung = agingStarSituation(model);
  model.setAge(5600);
  expect(describeAgingStarChange(earthYoung, agingStarSituation(model))).toContain("Optimistic zone only");
});

it("keeps extreme temperatures and their reference lines within the real history chart", () => {
  const model = new EnergyBalanceModel();
  model.timer.isPlayingProperty.value = false;
  const view = new TemperatureHistoryNode(model, 320, 230);
  const chart = view.children[0];
  if (!(chart instanceof ChartFrameNode)) {
    throw new Error("Temperature chart missing");
  }
  model.luminosityProperty.value = LUMINOSITY_RANGE.max;
  model.distanceProperty.value = ENERGY_DISTANCE_RANGE.min;
  model.albedoProperty.value = ALBEDO_RANGE.min;
  for (const spread of ["wholePlanet", "daySide"] as const) {
    model.heatSpreadProperty.value = spread;
    model.jumpToEquilibrium();
    model.advance(1);
    const temperature = model.temperatureProperty.value;
    expect(temperature).toBeGreaterThan(1500);
    expect(chart.getYAxis().max).toBeGreaterThan(temperature);
    expect(TEMPERATURE_DISPLAY_RANGE.contains(temperature)).toBe(true);
    const reference = chart.plotLayer.children[0];
    const curve = chart.plotLayer.children[2];
    expect(reference?.centerY).toBeCloseTo(chart.modelToViewY(temperature), 6);
    expect(curve?.top).toBeGreaterThanOrEqual(0);
    expect(curve?.bottom).toBeLessThanOrEqual(chart.viewHeight);
  }
  model.presetProperty.value = "earth";
  model.heatSpreadProperty.value = "wholePlanet";
  // Retain an axis large enough for hot samples until they leave the history window.
  expect(chart.getYAxis().max).toBeGreaterThan(1800);
  model.jumpToEquilibrium();
  model.advance(HISTORY_YEARS + 1);
  model.advance(1);
  expect(chart.getYAxis().max).toBe(400);
  model.reset();
  expect(chart.getYAxis().max).toBe(400);
});
