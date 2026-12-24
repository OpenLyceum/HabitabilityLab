/**
 * agingStarResponses.ts
 *
 * What the Aging Star screen tells screen-reader users as the star ages: a new
 * stage of the star, a new zone status, tidal locking, or the planet being
 * swallowed.
 */

import { StringUtils } from "scenerystack/phetcommon";
import type { ZoneStatus } from "../../common/model/habitableZone.js";
import { formatSpokenAge } from "../../common/view/formatters.js";
import { zoneStatusStringProperty } from "../../common/view/zoneStatusView.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { AgingStarModel, Stage } from "../model/AgingStarModel.js";

/** The facts whose changes are announced. */
export type AgingStarSituation = {
  readonly stage: Stage;
  readonly coreCollapsed: boolean;
  readonly status: ZoneStatus;
  readonly engulfed: boolean;
  readonly locked: boolean;
  /** Myr. */
  readonly lockAge: number;
};

export const agingStarSituation = (model: AgingStarModel): AgingStarSituation => ({
  stage: model.stageProperty.value,
  coreCollapsed: model.coreCollapsedProperty.value,
  status: model.statusProperty.value,
  engulfed: model.engulfedProperty.value,
  locked: model.lockedProperty.value,
  lockAge: model.historyProperty.value.lockAge,
});

/** One announcement for everything that changed, or null if nothing did. */
export function describeAgingStarChange(previous: AgingStarSituation, current: AgingStarSituation): string | null {
  const strings = StringManager.getInstance().getAgingStarStrings();
  const sentences: string[] = [];
  if (current.stage !== previous.stage) {
    sentences.push(
      StringUtils.fillIn(strings.stagePatternStringProperty.value, {
        value: strings.stage[`${current.stage}StringProperty`].value,
      }),
    );
  }
  if (current.engulfed) {
    if (!previous.engulfed) {
      sentences.push(strings.engulfedStringProperty.value);
    }
  } else {
    if (current.coreCollapsed && !previous.coreCollapsed) {
      sentences.push(strings.supernovaNoteStringProperty.value);
    }
    if (current.status !== previous.status || previous.engulfed) {
      sentences.push(zoneStatusStringProperty(current.status).value);
    }
    if (current.locked && !previous.locked) {
      sentences.push(
        StringUtils.fillIn(strings.lockedPatternStringProperty.value, { age: formatSpokenAge(current.lockAge) }),
      );
    }
  }
  // Some of these strings are labels without a full stop.
  return sentences.length > 0 ? sentences.map((s) => (s.endsWith(".") ? s : `${s}.`)).join(" ") : null;
}
