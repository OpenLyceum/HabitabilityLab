import { AGING_STAR_SCREEN_SUMMARY_CONTENT_SETTINGS } from "../../HabitabilityLabConstants.js";
/**
 * AgingStarScreenSummaryContent.ts
 *
 * The accessible screen summary for the Aging Star screen. Its current-details
 * paragraph stays live: the age, the star's stage and luminosity, and the
 * planet's distance and zone status, or its end.
 */

import { DerivedProperty, PatternStringProperty } from "scenerystack/axon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { formatSignificant, toPlainText } from "../../common/view/chartUtils.js";
import { formatAge, unitDependencies } from "../../common/view/formatters.js";
import { zoneStatusDependencies, zoneStatusStringProperty } from "../../common/view/zoneStatusView.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { AgingStarModel } from "../model/AgingStarModel.js";

export class AgingStarScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: AgingStarModel) {
    const stringManager = StringManager.getInstance();
    const a11y = stringManager.getAgingStarA11yStrings();
    const strings = stringManager.getAgingStarStrings();
    const stageNames = strings.stage;
    const plain = (value: number, digits: number): string => toPlainText(formatSignificant(value, digits));

    const separatorProperty = stringManager.getUnitStrings().decimalSeparatorStringProperty;
    const planetDetails = new PatternStringProperty(a11y.planetDetailsPatternStringProperty, {
      distance: new DerivedProperty([model.planetDistanceProperty, separatorProperty], (d) =>
        plain(d, AGING_STAR_SCREEN_SUMMARY_CONTENT_SETTINGS.PLAIN_DIGITS),
      ),
      status: DerivedProperty.deriveAny(
        [model.statusProperty, ...zoneStatusDependencies()],
        () => zoneStatusStringProperty(model.statusProperty.value).value,
      ),
    });

    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: new PatternStringProperty(a11y.currentDetailsPatternStringProperty, {
        age: DerivedProperty.deriveAny([model.ageProperty, ...unitDependencies()], () =>
          toPlainText(formatAge(model.ageProperty.value)),
        ),
        stage: DerivedProperty.deriveAny(
          [model.stageProperty, ...Object.values(stageNames)],
          () => stageNames[`${model.stageProperty.value}StringProperty`].value,
        ),
        luminosity: new DerivedProperty([model.starProperty, separatorProperty], (star) =>
          plain(star.luminosity, AGING_STAR_SCREEN_SUMMARY_CONTENT_SETTINGS.LUMINOSITY_PLAIN_DIGITS),
        ),
        planet: new DerivedProperty(
          [
            model.engulfedProperty,
            model.coreCollapsedProperty,
            strings.engulfedStringProperty,
            strings.supernovaNoteStringProperty,
            planetDetails,
          ],
          (engulfed, collapsed, engulfedText, supernovaNote, details) =>
            engulfed ? engulfedText : collapsed ? `${details} ${supernovaNote}` : details,
        ),
      }),
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
