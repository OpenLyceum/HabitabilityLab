import { ENERGY_SPACE_NODE_SETTINGS } from "../../HabitabilityLabConstants.js";
/**
 * EnergySpaceNode.ts
 *
 * The Energy Balance space view: the star at the left, the planet on a
 * logarithmic distance scale (draggable with the pointer or the arrow keys),
 * Solar System distances marked along the axis, and three kinds of arrow at the
 * planet — sunlight absorbed, sunlight reflected, infrared emitted — whose
 * widths follow the fluxes, so balance can be seen.
 */

import { DerivedProperty, Multilink, PatternStringProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { Shape } from "scenerystack/kite";
import {
  Circle,
  DragListener,
  Line,
  Node,
  type NodeOptions,
  Path,
  Rectangle,
  RichText,
  type TColor,
  Text,
} from "scenerystack/scenery";
import { AccessibleSlider, type AccessibleSliderOptions } from "scenerystack/sun";
import { reflectedFlux } from "../../common/model/climate.js";
import { SOLAR_PLANETS } from "../../common/model/planets.js";
import { formatSignificant, toPlainText } from "../../common/view/chartUtils.js";
import { createLogarithmicProxy } from "../../common/view/controls.js";
import { arrow, arrowWidthForFlux } from "../../common/view/fluxArrows.js";
import {
  bodyNameProperty,
  formatFlux,
  formatStarlight,
  unitDependencies,
  valueWithUnits,
} from "../../common/view/formatters.js";
import { StarNode } from "../../common/view/StarNode.js";
import HabitabilityLabColors from "../../HabitabilityLabColors.js";
import { ENERGY_DISTANCE_RANGE, FONTS, SOLAR_CONSTANT, SUN_TEMPERATURE_K } from "../../HabitabilityLabConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { EnergyBalanceModel } from "../model/EnergyBalanceModel.js";

const STAR_X: number = ENERGY_SPACE_NODE_SETTINGS.STAR_X;
const AXIS_LEFT_MARGIN: number = ENERGY_SPACE_NODE_SETTINGS.AXIS_LEFT_MARGIN;
const AXIS_RIGHT_MARGIN: number = ENERGY_SPACE_NODE_SETTINGS.AXIS_RIGHT_MARGIN;
const PLANET_RADIUS: number = ENERGY_SPACE_NODE_SETTINGS.PLANET_RADIUS;

const AccessibleSliderNode = AccessibleSlider(Node, 0);

/** Keyboard step of the planet, decades of distance (Shift: a quarter of it; Page Up/Down: five of them). */
const KEYBOARD_STEP_DECADES: number = ENERGY_SPACE_NODE_SETTINGS.KEYBOARD_STEP_DECADES;

export class EnergySpaceNode extends Node {
  public readonly planetNode: Node;

  public constructor(model: EnergyBalanceModel, width: number, height: number) {
    super();
    const strings = StringManager.getInstance().getEnergyBalanceStrings();
    const a11y = StringManager.getInstance().getEnergyBalanceA11yStrings();
    const units = StringManager.getInstance().getUnitStrings();
    const logDistanceProperty = createLogarithmicProxy(
      model.distanceProperty,
      ENERGY_DISTANCE_RANGE,
      ENERGY_SPACE_NODE_SETTINGS.DISTANCE_SIGNIFICANT_FIGURES,
    );

    const background = new Rectangle(0, 0, width, height, {
      fill: HabitabilityLabColors.spaceColorProperty,
      stroke: HabitabilityLabColors.spaceBorderColorProperty,
      cornerRadius: ENERGY_SPACE_NODE_SETTINGS.BACKGROUND_CORNER_RADIUS,
    });

    const axisY = height - 34;
    const planetY = axisY - 78;
    const left = AXIS_LEFT_MARGIN;
    const right = width - AXIS_RIGHT_MARGIN;
    const logSpan = Math.log(ENERGY_DISTANCE_RANGE.max / ENERGY_DISTANCE_RANGE.min);
    const xForDistance = (d: number): number =>
      left + ((right - left) * Math.log(d / ENERGY_DISTANCE_RANGE.min)) / logSpan;
    const distanceForX = (x: number): number =>
      ENERGY_DISTANCE_RANGE.constrainValue(
        ENERGY_DISTANCE_RANGE.min * Math.exp(((x - left) / (right - left)) * logSpan),
      );

    // ── Distance axis ─────────────────────────────────────────────────────────
    const axisShape = new Shape().moveTo(left, axisY).lineTo(right, axisY);
    const tickLabels: Node[] = [];
    for (const d of [0.1, 0.2, 0.5, 1, 2, 5]) {
      const x = xForDistance(d);
      axisShape.moveTo(x, axisY).lineTo(x, axisY + 5);
      const label = new Text("", { font: FONTS.TICK_LABEL, fill: HabitabilityLabColors.spaceTextColorProperty });
      units.decimalSeparatorStringProperty.link(() => {
        label.string = formatSignificant(d, 1);
        label.centerX = x;
        label.top = axisY + ENERGY_SPACE_NODE_SETTINGS.TOP_OFFSET;
      });
      tickLabels.push(label);
    }
    const axis = new Path(axisShape, { stroke: HabitabilityLabColors.spaceTextColorProperty, lineWidth: 1 });
    const axisTitle = new Text(strings.distanceAxisStringProperty, {
      font: FONTS.SMALL,
      fill: HabitabilityLabColors.spaceTextColorProperty,
      maxWidth: right - left,
    });
    axisTitle.boundsProperty.link(() => {
      axisTitle.centerX = (left + right) / 2;
      axisTitle.top = axisY + 18;
    });

    // Solar System planets as small marks above the axis.
    const solarMarks = SOLAR_PLANETS.map((planet) => {
      const x = xForDistance(planet.distance);
      return new Node({
        children: [
          new Line(x, axisY - 6, x, axisY, {
            stroke: HabitabilityLabColors.earthColorProperty,
            lineWidth: ENERGY_SPACE_NODE_SETTINGS.SOLAR_MARKS_LINE_WIDTH,
          }),
          new Text(bodyNameProperty(planet.key), {
            font: FONTS.SMALL,
            fill: HabitabilityLabColors.spaceMutedTextColorProperty,
            centerX: x,
            bottom: axisY - ENERGY_SPACE_NODE_SETTINGS.SOLAR_MARKS_BOTTOM_OFFSET,
            maxWidth: ENERGY_SPACE_NODE_SETTINGS.SOLAR_MARKS_MAX_WIDTH,
          }),
        ],
      });
    });

    // ── Star ──────────────────────────────────────────────────────────────────
    const star = new StarNode(16, SUN_TEMPERATURE_K, { x: STAR_X, y: planetY });
    model.luminosityProperty.link((luminosity) => {
      // 12 px at 0.001 L☉ up to 26 px at 10 L☉ (a drawing scale, not true size).
      star.setRadius(12 + 3.5 * Math.log10(luminosity / 0.001));
    });

    // ── Planet and arrows ─────────────────────────────────────────────────────
    const absorbedArrow = new Path(null, { fill: HabitabilityLabColors.sunlightColorProperty });
    const reflectedArrow = new Path(null, { fill: HabitabilityLabColors.reflectedColorProperty });
    const infraredArrows = [0, 1, 2].map(() => new Path(null, { fill: HabitabilityLabColors.infraredColorProperty }));
    const planetDisc = new Circle(PLANET_RADIUS, {
      fill: HabitabilityLabColors.planetColorProperty,
      stroke: HabitabilityLabColors.spaceTextColorProperty,
      lineWidth: 1,
      cursor: "pointer",
    });
    // The night side, shading the half away from the star.
    const nightSide = new Path(new Shape().arc(0, 0, PLANET_RADIUS, -Math.PI / 2, Math.PI / 2, false).close(), {
      fill: HabitabilityLabColors.nightSideShadeColorProperty,
      pickable: false,
    });
    const planetOptions: AccessibleSliderOptions & NodeOptions = {
      // A slider to assistive technology, stepping in decades of distance.
      valueProperty: logDistanceProperty,
      enabledRangeProperty: logDistanceProperty.rangeProperty,
      keyboardStep: KEYBOARD_STEP_DECADES,
      shiftKeyboardStep: KEYBOARD_STEP_DECADES / 4,
      pageKeyboardStep: KEYBOARD_STEP_DECADES * 5,
      pdomCreateAriaValueText: () =>
        toPlainText(
          valueWithUnits(
            formatSignificant(model.distanceProperty.value, ENERGY_SPACE_NODE_SETTINGS.DISTANCE_SIGNIFICANT_FIGURES),
            units.spoken.auStringProperty.value,
          ),
        ),
      pdomDependencies: [
        units.valueUnitsPatternStringProperty,
        units.decimalSeparatorStringProperty,
        units.spoken.auStringProperty,
      ],
      children: [planetDisc, nightSide],
      accessibleName: a11y.controls.distanceStringProperty,
      accessibleHelpText: StringManager.getInstance().getCommonStrings().keyboardHelp.movePlanetStringProperty,
      y: planetY,
    };
    const planetNode = new AccessibleSliderNode(planetOptions);
    this.planetNode = planetNode;

    // Keep the planet where it was grabbed instead of centring it on the pointer.
    let grabOffset = 0;
    planetNode.addInputListener(
      new DragListener({
        start: (event) => {
          grabOffset = planetNode.x - this.globalToLocalPoint(event.pointer.point).x;
        },
        drag: (event) => {
          model.distanceProperty.value = distanceForX(this.globalToLocalPoint(event.pointer.point).x + grabOffset);
        },
      }),
    );

    const arrowsLayer = new Node({ children: [absorbedArrow, reflectedArrow, ...infraredArrows], pickable: false });

    Multilink.multilink(
      [
        model.distanceProperty,
        model.absorbedProperty,
        model.emittedProperty,
        model.starlightProperty,
        model.albedoProperty,
        model.heatSpreadProperty,
      ],
      (distance, absorbed, emitted, s, albedo, spread) => {
        const x = xForDistance(distance);
        planetNode.x = x;
        const inLength = Math.min(70, Math.max(30, x - STAR_X - 40));
        const absorbedWidth = arrowWidthForFlux(absorbed);
        absorbedArrow.shape = arrow(
          x - PLANET_RADIUS - inLength,
          planetY,
          x - PLANET_RADIUS - 1,
          planetY,
          absorbedWidth,
        );
        const reflected = reflectedFlux(s, albedo, spread);
        const reflectedWidth = arrowWidthForFlux(reflected);
        reflectedArrow.visible = reflected > 1;
        reflectedArrow.shape = arrow(
          x - PLANET_RADIUS - 2,
          planetY - 14,
          x - PLANET_RADIUS - 40,
          planetY - 44,
          reflectedWidth,
        );
        const emittedWidth = arrowWidthForFlux(emitted);
        const irLength = 46;
        [0, -Math.PI / 4, Math.PI / 4].forEach((angle, i) => {
          const irArrow = infraredArrows[i] as Path;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          irArrow.shape = arrow(
            x + (PLANET_RADIUS + 3) * cos,
            planetY + (PLANET_RADIUS + 3) * sin,
            x + (PLANET_RADIUS + 3 + irLength) * cos,
            planetY + (PLANET_RADIUS + 3 + irLength) * sin,
            emittedWidth / (i === 0 ? 1 : 1.6),
          );
          irArrow.visible = emitted > 0.5;
        });
      },
    );

    // ── Starlight readout and legend ──────────────────────────────────────────
    const starlightReadout = new RichText(
      new PatternStringProperty(strings.starlightPatternStringProperty, {
        value: DerivedProperty.deriveAny([model.starlightProperty, ...unitDependencies()], () =>
          formatStarlight(model.starlightProperty.value),
        ),
        watts: DerivedProperty.deriveAny([model.starlightProperty, ...unitDependencies()], () =>
          formatFlux(model.starlightProperty.value * SOLAR_CONSTANT),
        ),
      }),
      {
        font: FONTS.READOUT,
        fill: HabitabilityLabColors.spaceTextColorProperty,
        left: ENERGY_SPACE_NODE_SETTINGS.STARLIGHT_READOUT_LEFT,
        top: ENERGY_SPACE_NODE_SETTINGS.STARLIGHT_READOUT_TOP,
        maxWidth: width / 2,
      },
    );

    const legendItem = (fill: TColor, label: TReadOnlyProperty<string>): Node =>
      new Node({
        children: [
          new Rectangle(
            0,
            0,
            ENERGY_SPACE_NODE_SETTINGS.LEGEND_ITEM_WIDTH,
            ENERGY_SPACE_NODE_SETTINGS.LEGEND_ITEM_HEIGHT,
            { fill: fill, centerY: 0 },
          ),
          new Text(label, {
            font: FONTS.SMALL,
            fill: HabitabilityLabColors.spaceTextColorProperty,
            left: ENERGY_SPACE_NODE_SETTINGS.LEGEND_ITEM_LEFT,
            centerY: 0,
            maxWidth: ENERGY_SPACE_NODE_SETTINGS.LEGEND_ITEM_MAX_WIDTH,
          }),
        ],
      });
    const legend = new Node({
      children: [
        legendItem(HabitabilityLabColors.sunlightColorProperty, strings.absorbedStringProperty),
        legendItem(HabitabilityLabColors.reflectedColorProperty, strings.reflectedStringProperty),
        legendItem(HabitabilityLabColors.infraredColorProperty, strings.emittedStringProperty),
      ],
    });
    legend.children.forEach((child, i) => {
      child.y = i * ENERGY_SPACE_NODE_SETTINGS.Y_FACTOR;
    });
    legend.right = width - ENERGY_SPACE_NODE_SETTINGS.RIGHT_OFFSET;
    legend.top = ENERGY_SPACE_NODE_SETTINGS.TOP_TOP;

    this.children = [
      background,
      axis,
      ...tickLabels,
      axisTitle,
      ...solarMarks,
      star,
      arrowsLayer,
      planetNode,
      starlightReadout,
      legend,
    ];
  }
}
