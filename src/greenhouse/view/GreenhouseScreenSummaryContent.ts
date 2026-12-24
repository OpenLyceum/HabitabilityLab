import { roundSymmetric } from "scenerystack/dot";
import { GREENHOUSE_SCREEN_SUMMARY_CONTENT_SETTINGS } from "../../HabitabilityLabConstants.js";
/**
 * GreenhouseScreenSummaryContent.ts
 *
 * The accessible screen summary for the Greenhouse screen. Its current-details
 * paragraph stays live: bare-rock and surface temperatures, pressure, and what
 * water would do at the surface.
 */

import { DerivedProperty, PatternStringProperty } from "scenerystack/axon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { formatSignificant, toPlainText } from "../../common/view/chartUtils.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { GreenhouseModel } from "../model/GreenhouseModel.js";

export class GreenhouseScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: GreenhouseModel) {
    const stringManager = StringManager.getInstance();
    const a11y = stringManager.getGreenhouseA11yStrings();
    const strings = stringManager.getGreenhouseStrings();
    const separatorProperty = stringManager.getUnitStrings().decimalSeparatorStringProperty;

    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: new PatternStringProperty(a11y.currentDetailsPatternStringProperty, {
        bare: new DerivedProperty([model.equilibriumTemperatureProperty], (t) => String(roundSymmetric(t))),
        surface: new DerivedProperty([model.surfaceTemperatureProperty], (t) => String(roundSymmetric(t))),
        pressure: new DerivedProperty([model.pressureProperty, separatorProperty], (bar) =>
          toPlainText(formatSignificant(bar, GREENHOUSE_SCREEN_SUMMARY_CONTENT_SETTINGS.FORMAT_SIGNIFICANT_DIGITS)),
        ),
        verdict: new DerivedProperty(
          [
            model.phaseProperty,
            strings.verdictIceStringProperty,
            strings.verdictLiquidStringProperty,
            strings.verdictVapourStringProperty,
            strings.verdictSupercriticalStringProperty,
          ],
          (phase, ice, liquid, vapour, supercritical) =>
            phase === "ice" ? ice : phase === "liquid" ? liquid : phase === "vapour" ? vapour : supercritical,
        ),
      }),
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
