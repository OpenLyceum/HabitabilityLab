import { ZONE_SYSTEM_VIEW_NODE_SETTINGS } from "../../HabitabilityLabConstants.js";
/**
 * ZoneSystemViewNode.ts
 *
 * A top view of the chosen star, to scale: the optimistic and conservative
 * zones as rings, and the star's planets on circular orbits (clicking one
 * selects it). The scale fits the outer edge or the outermost planet, and a
 * scale bar shows it, since TRAPPIST-1's zone is fifty times smaller than the
 * Sun's.
 */

import { Multilink, NumberProperty } from "scenerystack/axon";
import { Shape } from "scenerystack/kite";
import { Circle, FireListener, Line, Node, Path, Rectangle, Text } from "scenerystack/scenery";
import { starRadius } from "../../common/model/habitableZone.js";
import { formatAU, unitDependencies } from "../../common/view/formatters.js";
import { StarNode } from "../../common/view/StarNode.js";
import HabitabilityLabColors from "../../HabitabilityLabColors.js";
import { AU_M, FONTS, SUN_RADIUS_M } from "../../HabitabilityLabConstants.js";
import type { ZoneEdgesModel } from "../model/ZoneEdgesModel.js";

/** The smallest of 1, 2 or 5 × 10ⁿ not above `value`. */
const niceFloor = (value: number): number => {
  const decade = 10 ** Math.floor(Math.log10(value));
  const m = value / decade;
  return decade * (m >= 5 ? 5 : m >= 2 ? 2 : 1);
};

export class ZoneSystemViewNode extends Node {
  public constructor(model: ZoneEdgesModel, size: number) {
    super();
    const center = size / 2;
    const background = new Rectangle(0, 0, size, size, {
      fill: HabitabilityLabColors.spaceColorProperty,
      stroke: HabitabilityLabColors.spaceBorderColorProperty,
      cornerRadius: ZONE_SYSTEM_VIEW_NODE_SETTINGS.BACKGROUND_CORNER_RADIUS,
    });

    // Four nested discs make the two rings: optimistic outer, conservative outer,
    // conservative inner (back to optimistic), optimistic inner (back to space).
    const optimisticOuter = new Circle(1, { fill: HabitabilityLabColors.optimisticZoneColorProperty });
    const conservativeOuter = new Circle(1, { fill: HabitabilityLabColors.conservativeZoneColorProperty });
    const conservativeInner = new Circle(1, { fill: HabitabilityLabColors.optimisticZoneColorProperty });
    const optimisticInner = new Circle(1, { fill: HabitabilityLabColors.spaceColorProperty });
    const rings = new Node({
      children: [optimisticOuter, conservativeOuter, conservativeInner, optimisticInner],
      x: center,
      y: center,
    });

    const star = new StarNode(4, 5772, { x: center, y: center });
    const orbits = new Node({ x: center, y: center });
    const scaleBar = new Line(0, 0, 1, 0, {
      stroke: HabitabilityLabColors.spaceTextColorProperty,
      lineWidth: ZONE_SYSTEM_VIEW_NODE_SETTINGS.SCALE_BAR_LINE_WIDTH,
    });
    const scaleBarAUProperty = new NumberProperty(1);
    const scaleText = new Text("", { font: FONTS.SMALL, fill: HabitabilityLabColors.spaceTextColorProperty });

    Multilink.multilink(
      [
        model.systemProperty,
        model.distancesProperty,
        model.starLuminosityProperty,
        model.starTemperatureProperty,
        model.selectedPlanetProperty,
      ],
      (system, distances, luminosity, temperature, selected) => {
        const farthest = Math.max(distances.earlyMars, ...system.planets.map((p) => p.distance));
        const pxPerAU = (center - 12) / (1.08 * farthest);
        optimisticOuter.radius = distances.earlyMars * pxPerAU;
        conservativeOuter.radius = distances.maximumGreenhouse * pxPerAU;
        conservativeInner.radius = distances.runawayGreenhouse * pxPerAU;
        optimisticInner.radius = distances.recentVenus * pxPerAU;

        // The star at true size when that is visible, else 4 px.
        const radiusAU = (starRadius(luminosity, temperature) * SUN_RADIUS_M) / AU_M;
        star.setRadius(Math.max(4, radiusAU * pxPerAU));
        star.setTemperature(temperature);

        for (const child of orbits.children) {
          child.dispose();
        }
        orbits.children = system.planets.map((planet) => {
          const r = planet.distance * pxPerAU;
          const isSelected = planet === selected;
          const orbit = new Path(Shape.circle(0, 0, r), {
            stroke: HabitabilityLabColors.orbitColorProperty,
            lineWidth: isSelected
              ? ZONE_SYSTEM_VIEW_NODE_SETTINGS.ORBIT_LINE_WIDTH
              : ZONE_SYSTEM_VIEW_NODE_SETTINGS.THIN_ORBIT_LINE_WIDTH,
          });
          // Planets spread around their orbits so close ones do not overlap.
          const angle = -Math.PI / 4 + system.planets.indexOf(planet) * 0.9;
          const dot = new Circle(isSelected ? 5.5 : 4, {
            fill: planet.bodyKey
              ? HabitabilityLabColors.earthColorProperty
              : HabitabilityLabColors.exoplanetColorProperty,
            stroke: isSelected ? HabitabilityLabColors.spaceSelectedColorProperty : null,
            lineWidth: ZONE_SYSTEM_VIEW_NODE_SETTINGS.DOT_LINE_WIDTH,
            x: r * Math.cos(angle),
            y: r * Math.sin(angle),
            cursor: "pointer",
            touchArea: Shape.circle(0, 0, ZONE_SYSTEM_VIEW_NODE_SETTINGS.DOT_RADIUS),
          });
          // Pointer-only shortcut: keyboard users reach every planet in the active
          // system via the Planet radio buttons in ZoneEdgesScreenView.
          dot.addInputListener(
            new FireListener({
              fire: () => {
                model.selectedPlanetProperty.value = planet;
              },
            }),
          );
          const outline = new Circle(ZONE_SYSTEM_VIEW_NODE_SETTINGS.SELECTION_OUTLINE_RADIUS, {
            stroke: HabitabilityLabColors.spaceColorProperty,
            lineWidth: ZONE_SYSTEM_VIEW_NODE_SETTINGS.SELECTION_OUTLINE_LINE_WIDTH,
            translation: dot.translation,
            visible: isSelected,
            pickable: false,
          });
          return new Node({ children: [orbit, outline, dot] });
        });

        scaleBarAUProperty.value = niceFloor(farthest / 3);
        scaleBar.setLine(12, size - 14, 12 + scaleBarAUProperty.value * pxPerAU, size - 14);
      },
    );
    Multilink.multilinkAny([scaleBarAUProperty, ...unitDependencies()], () => {
      scaleText.string = formatAU(scaleBarAUProperty.value);
      scaleText.left = ZONE_SYSTEM_VIEW_NODE_SETTINGS.LEFT_LEFT;
      scaleText.bottom = size - ZONE_SYSTEM_VIEW_NODE_SETTINGS.BOTTOM_OFFSET;
    });

    this.children = [background, rings, orbits, star, scaleBar, scaleText];
    this.clipArea = Shape.rect(0, 0, size, size);
  }
}
