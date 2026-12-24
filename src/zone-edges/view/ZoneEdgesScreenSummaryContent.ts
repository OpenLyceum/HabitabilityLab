import { roundSymmetric } from "scenerystack/dot";
import { ZONE_EDGES_SCREEN_SUMMARY_CONTENT_SETTINGS } from "../../HabitabilityLabConstants.js";
/**
 * ZoneEdgesScreenSummaryContent.ts
 *
 * The accessible screen summary for the Zone Edges screen. Its current-details
 * paragraph stays live: the star's temperature, the conservative zone's extent,
 * and where the selected planet falls.
 */

import { DerivedProperty, PatternStringProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { formatSignificant, toPlainText } from "../../common/view/chartUtils.js";
import { bodyNameProperty } from "../../common/view/formatters.js";
import { zoneStatusDependencies, zoneStatusStringProperty } from "../../common/view/zoneStatusView.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { ZoneEdgesModel } from "../model/ZoneEdgesModel.js";

export class ZoneEdgesScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: ZoneEdgesModel) {
    const a11y = StringManager.getInstance().getZoneEdgesA11yStrings();
    const separatorProperty = StringManager.getInstance().getUnitStrings().decimalSeparatorStringProperty;
    const plain = (value: number, digits: number): string => toPlainText(formatSignificant(value, digits));

    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: new PatternStringProperty(a11y.currentDetailsPatternStringProperty, {
        temperature: new DerivedProperty([model.starTemperatureProperty], (t) => String(roundSymmetric(t))),
        inner: new DerivedProperty([model.distancesProperty, separatorProperty], (d) =>
          plain(d.runawayGreenhouse, ZONE_EDGES_SCREEN_SUMMARY_CONTENT_SETTINGS.PLAIN_DIGITS),
        ),
        outer: new DerivedProperty([model.distancesProperty, separatorProperty], (d) =>
          plain(d.maximumGreenhouse, ZONE_EDGES_SCREEN_SUMMARY_CONTENT_SETTINGS.PLAIN_DIGITS),
        ),
        planet: DerivedProperty.deriveAny(
          [
            model.selectedPlanetProperty,
            model.selectedStatusProperty,
            a11y.planetDetailsPatternStringProperty,
            separatorProperty,
            ...zoneStatusDependencies(),
          ],
          () => {
            const planet = model.selectedPlanetProperty.value;
            const status = model.selectedStatusProperty.value;
            if (!(planet && status)) {
              return "";
            }
            return StringUtils.fillIn(a11y.planetDetailsPatternStringProperty.value, {
              name: planet.bodyKey ? bodyNameProperty(planet.bodyKey).value : planet.name,
              starlight: plain(planet.insolation, ZONE_EDGES_SCREEN_SUMMARY_CONTENT_SETTINGS.INSOLATION_PLAIN_DIGITS),
              status: zoneStatusStringProperty(status).value,
            });
          },
        ),
      }),
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
