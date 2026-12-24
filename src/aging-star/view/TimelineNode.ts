import { TIMELINE_NODE_SETTINGS } from "../../HabitabilityLabConstants.js";
/**
 * TimelineNode.ts
 *
 * The star's life along a time axis: luminosity (log) against age, a strip
 * above it coloured by the planet's zone status at each age (grey once it is
 * engulfed), marks for the end of the main sequence, tidal locking, engulfment,
 * the Sun's present age and the age of the universe, and an age cursor that
 * can be dragged with the pointer or moved with the arrow keys.
 */

import { DerivedProperty, Multilink, type TReadOnlyProperty } from "scenerystack/axon";
import { Shape } from "scenerystack/kite";
import { DragListener, Node, type NodeOptions, Path, Rectangle, type SceneryEvent, Text } from "scenerystack/scenery";
import { AccessibleSlider, type AccessibleSliderOptions } from "scenerystack/sun";
import { mainSequenceEndMyr, sampleTrack } from "../../common/model/stellarTracks.js";
import { ChartFrameNode } from "../../common/view/ChartFrameNode.js";
import { formatSpokenAge, spokenAgeDependencies } from "../../common/view/formatters.js";
import { zoneStatusColor } from "../../common/view/zoneStatusView.js";
import HabitabilityLabColors from "../../HabitabilityLabColors.js";
import { FONTS, SUN_AGE_MYR, UNIVERSE_AGE_MYR } from "../../HabitabilityLabConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { AgingStarModel, HistoryRow } from "../model/AgingStarModel.js";

const STRIP_HEIGHT: number = TIMELINE_NODE_SETTINGS.STRIP_HEIGHT;
const STRIP_GAP: number = TIMELINE_NODE_SETTINGS.STRIP_GAP;

const AccessibleSliderNode = AccessibleSlider(Node, 0);

/** Keyboard step of the cursor, as a fraction of the window (Shift: a fifth of it; Page Up/Down: ten of them). */
const KEYBOARD_STEP = 1 / 200;

export class TimelineNode extends Node {
  /** The focusable cursor (for the PDOM order). */
  public readonly cursorNode: Node;

  public constructor(model: AgingStarModel, width: number, height: number) {
    super();
    const strings = StringManager.getInstance().getAgingStarStrings();
    const a11y = StringManager.getInstance().getAgingStarA11yStrings();

    /** Model x is in Gyr when the window spans at least 2 Gyr, else in Myr. */
    const usesGyr = (): boolean => model.windowProperty.value.max >= 2000;
    const axisLabelProperty = new DerivedProperty(
      [model.windowProperty, strings.ageAxisStringProperty, strings.ageAxisMyrStringProperty],
      (window, gyr, myr) => (window.max >= 2000 ? gyr : myr),
    );
    const chart = new ChartFrameNode({
      viewWidth: width,
      viewHeight: height,
      xAxis: { min: 0, max: 1 },
      yAxis: { min: 0.1, max: 10, log: true },
      xAxisLabelProperty: axisLabelProperty,
      yAxisLabelProperty: strings.luminosityAxisStringProperty,
      targetDivisions: 8,
    });
    const xOfAge = (age: number): number => chart.modelToViewX(usesGyr() ? age / 1000 : age);
    const ageOfX = (x: number): number => chart.viewToModelX(x) * (usesGyr() ? 1000 : 1);

    const curve = new Path(null, {
      stroke: HabitabilityLabColors.luminosityCurveColorProperty,
      lineWidth: TIMELINE_NODE_SETTINGS.CURVE_LINE_WIDTH,
    });
    const strip = new Node({ y: -STRIP_GAP - STRIP_HEIGHT });
    const markers = new Node();

    const redraw = (): void => {
      const window = model.windowProperty.value;
      const history = model.historyProperty.value;
      const rows = history.rows.filter((r) => r.star.ageMyr > window.min && r.star.ageMyr < window.max);
      // Sampling both ends makes the curve span the window even where the table is sparse.
      const stars = [
        sampleTrack(model.trackProperty.value, window.min),
        ...rows.map((r) => r.star),
        sampleTrack(model.trackProperty.value, window.max),
      ];
      const luminosities = stars.map((star) => star.luminosity);
      const lMin = Math.max(1e-5, Math.min(...luminosities) / 1.5);
      const lMax = Math.max(...luminosities) * 1.5;
      const scale = usesGyr() ? 1000 : 1;
      chart.setAxes(
        { min: window.min / scale, max: window.max / scale },
        { min: 10 ** Math.floor(Math.log10(lMin)), max: 10 ** Math.ceil(Math.log10(lMax)), log: true },
      );
      curve.shape = chart.polyline(stars.map((star) => [star.ageMyr / scale, star.luminosity] as const));

      // Status strip: one rectangle per run of equal status.
      for (const child of strip.children) {
        child.dispose();
      }
      const segments: Node[] = [];
      let runStart: HistoryRow | null = null;
      let runKey = "";
      const keyOf = (row: HistoryRow): string => (row.star.ageMyr >= history.engulfAge ? "engulfed" : row.status);
      const closeRun = (endAge: number): void => {
        if (runStart) {
          const x0 = Math.max(0, xOfAge(runStart.star.ageMyr));
          const x1 = Math.min(width, xOfAge(endAge));
          segments.push(
            new Rectangle(x0, 0, Math.max(0.5, x1 - x0), STRIP_HEIGHT, {
              fill:
                runKey === "engulfed" ? HabitabilityLabColors.mutedTextColorProperty : zoneStatusColor(runStart.status),
            }),
          );
        }
      };
      for (const row of history.rows) {
        if (row.star.ageMyr > window.max) {
          break;
        }
        if (keyOf(row) !== runKey) {
          closeRun(row.star.ageMyr);
          runStart = row;
          runKey = keyOf(row);
        }
      }
      closeRun(window.max);
      strip.children = segments;

      // Milestones.
      for (const child of markers.children) {
        // Each wrapper owns its path and localized Text, which subscribes to a live string Property.
        child.disposeSubtree();
      }
      const track = model.trackProperty.value;
      const milestones: [number, TReadOnlyProperty<string>, typeof HabitabilityLabColors.textColorProperty][] = [
        [mainSequenceEndMyr(track), strings.msEndStringProperty, HabitabilityLabColors.mutedTextColorProperty],
        [history.lockAge, strings.lockMarkerStringProperty, HabitabilityLabColors.tidalLockColorProperty],
        [history.engulfAge, strings.engulfMarkerStringProperty, HabitabilityLabColors.tooHotColorProperty],
        [UNIVERSE_AGE_MYR, strings.universeAgeStringProperty, HabitabilityLabColors.mutedTextColorProperty],
      ];
      if (track.mass === 1) {
        milestones.push([SUN_AGE_MYR, strings.sunTodayStringProperty, HabitabilityLabColors.earthColorProperty]);
      }
      let labelRow = 0;
      markers.children = milestones
        .filter(([age]) => age > window.min && age < window.max)
        .sort(([a], [b]) => a - b)
        .map(([age, label, color]) => {
          const x = xOfAge(age);
          const text = new Text(label, {
            font: FONTS.SMALL,
            fill: color,
            maxWidth: TIMELINE_NODE_SETTINGS.TEXT_MAX_WIDTH,
          });
          text.left = x + TIMELINE_NODE_SETTINGS.REDRAW_LEFT_OFFSET;
          text.top =
            2 + TIMELINE_NODE_SETTINGS.REDRAW_TOP_FACTOR * (labelRow++ % TIMELINE_NODE_SETTINGS.LABEL_ROW_MODULUS);
          if (text.right > width) {
            text.right = x - TIMELINE_NODE_SETTINGS.REDRAW_RIGHT_OFFSET;
          }
          return new Node({
            children: [
              new Path(new Shape().moveTo(x, 0).lineTo(x, height), {
                stroke: color,
                lineDash: [TIMELINE_NODE_SETTINGS.REDRAW_LINE_DASH_DASH, TIMELINE_NODE_SETTINGS.REDRAW_LINE_DASH_DASH],
              }),
              text,
            ],
          });
        });
    };
    Multilink.multilink([model.historyProperty, model.windowProperty], redraw);

    // ── Age cursor ────────────────────────────────────────────────────────────
    const cursorLine = new Path(null, {
      stroke: HabitabilityLabColors.cursorColorProperty,
      lineWidth: TIMELINE_NODE_SETTINGS.CURSOR_LINE_LINE_WIDTH,
    });
    const handle = new Path(
      new Shape()
        .moveTo(0, 0)
        .lineTo(TIMELINE_NODE_SETTINGS.HANDLE_X, TIMELINE_NODE_SETTINGS.HANDLE_Y)
        .lineTo(TIMELINE_NODE_SETTINGS.HANDLE_X_SEGMENT_2, TIMELINE_NODE_SETTINGS.HANDLE_Y)
        .close(),
      {
        fill: HabitabilityLabColors.cursorColorProperty,
        cursor: "ew-resize",
        touchArea: Shape.rect(
          TIMELINE_NODE_SETTINGS.HANDLE_X_SEGMENT_3,
          TIMELINE_NODE_SETTINGS.HANDLE_Y_SEGMENT_2,
          TIMELINE_NODE_SETTINGS.HANDLE_WIDTH,
          TIMELINE_NODE_SETTINGS.HANDLE_HEIGHT,
        ),
      },
    );
    const cursorOptions: AccessibleSliderOptions & NodeOptions = {
      children: [handle],
      valueProperty: model.ageProperty,
      enabledRangeProperty: model.windowProperty,
      startDrag: () => {
        model.timer.isPlayingProperty.value = false;
      },
      pdomCreateAriaValueText: () => formatSpokenAge(model.ageProperty.value),
      pdomDependencies: spokenAgeDependencies(),
      accessibleName: a11y.controls.ageStringProperty,
      accessibleHelpText: StringManager.getInstance().getCommonStrings().keyboardHelp.moveAgeStringProperty,
    };
    const cursorNode = new AccessibleSliderNode(cursorOptions);
    model.windowProperty.link((window) => {
      cursorNode.keyboardStep = KEYBOARD_STEP * window.getLength();
      cursorNode.shiftKeyboardStep = cursorNode.keyboardStep / 5;
      cursorNode.pageKeyboardStep = cursorNode.keyboardStep * 10;
    });
    this.cursorNode = cursorNode;
    Multilink.multilink([model.ageProperty, model.windowProperty], (age) => {
      const x = Math.min(width, Math.max(0, xOfAge(age)));
      cursorLine.shape = new Shape().moveTo(x, -STRIP_GAP - STRIP_HEIGHT - 4).lineTo(x, height);
      cursorNode.x = x;
      cursorNode.y = height;
    });

    // Pressing anywhere on the plot (or the handle) moves the cursor there.
    const pressArea = new Rectangle(0, -STRIP_GAP - STRIP_HEIGHT, width, height + STRIP_GAP + STRIP_HEIGHT, {
      fill: "rgba(0,0,0,0)",
      cursor: "ew-resize",
    });
    const setFromPointer = (event: SceneryEvent): void => {
      model.timer.isPlayingProperty.value = false;
      model.setAge(ageOfX(chart.globalToLocalPoint(event.pointer.point).x));
    };
    pressArea.addInputListener(new DragListener({ press: setFromPointer, drag: setFromPointer }));
    handle.addInputListener(new DragListener({ press: setFromPointer, drag: setFromPointer }));

    chart.plotLayer.children = [curve];
    chart.overlayLayer.children = [strip, markers, pressArea, cursorLine, cursorNode];
    this.children = [chart];
  }
}
