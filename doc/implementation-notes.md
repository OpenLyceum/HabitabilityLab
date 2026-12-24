# Habitability Lab — Implementation Notes

Developer-facing notes. The physics is in [model.md](./model.md).

## Architecture

```
src/main.ts
  ├─ src/energy-balance/  EnergyBalanceScreen  ─ EnergyBalanceModel  ─ EnergyBalanceScreenView
  ├─ src/greenhouse/      GreenhouseScreen     ─ GreenhouseModel     ─ GreenhouseScreenView
  ├─ src/zone-edges/      ZoneEdgesScreen      ─ ZoneEdgesModel      ─ ZoneEdgesScreenView
  ├─ src/aging-star/      AgingStarScreen      ─ AgingStarModel      ─ AgingStarScreenView
  └─ src/escape/          EscapeScreen         ─ EscapeModel         ─ EscapeScreenView

src/common/model/   pure physics (no scenery): climate, water, habitableZone, stellarTracks,
                    tidalLock, escape, planets (+ data/planets.json, data/shzStars.ts)
src/common/view/    ChartFrameNode, chartUtils, controls, formatters, fluxArrows, StarNode,
                    zoneStatusView
src/preferences/    "Show equations" preference (`?showEquations` / `?showEquations=true`, off by default)
```

The five screen models are independent. `src/main.ts` passes one `HabitabilityLabPreferencesModel` to
the preferences dialog and the four screens that display equations (`EnergyBalanceScreen`,
`GreenhouseScreen`, `ZoneEdgesScreen`, `EscapeScreen`; `AgingStarScreen` does not take preferences).

## Key design decisions

- **Presets mark themselves "custom".** Each preset-driven model sets its sliders inside an
  `applyingPreset` guard; any other change to those sliders switches the preset to `custom`
  (and, on Energy Balance, hides the measured temperature).
- **Energy Balance integrates in years.** `stepTemperature` sub-steps so each step is under a fifth
  of the local relaxation time C/(4σT³); dt is capped at 0.1 s of wall time so a background tab does
  not jump decades. The history keeps the last 30 years and is drawn against "years from now", so
  the axis never scrolls; the temperature axis steps through 300–1000 K, then grows in 500 K
  increments with 8 % headroom. The thermometer spans 0–2000 K, covering the hottest allowed
  day-side equilibrium (~1861 K).
- **One chart frame for everything.** `ChartFrameNode` maps with its own log/reversed axes
  instead of a bamboo `ChartTransform` (which cannot reverse or log). Callers draw with
  `polyline` and redraw on `axesChangedEmitter`. Log ticks label 1-2-5 when a decade is wider than
  140 px, otherwise only decades (every other decade below 22 px).
- **Zone Edges luminosity.** Real hosts get L = S·a² from their own planet's starlight and orbit,
  so the planets land exactly on the archive's insolation; the slider star uses the dwarf table.
  The planet radio group is rebuilt (and the old one disposed) when the star changes.
- **Aging Star history.** `computeHistory` runs once per (track, starting distance). It brackets
  all four zone edges in 16 subdivisions of each track interval and resolves sign-changing brackets
  with 48 bisections on `sampleTrack`. Crossing rows split the timeline strip and cumulative zone
  residence at the same ages; a row's status describes the interval following it. The history also
  records engulfment age (R★ ≥ d) and lock age (age ≥ t_lock(d, M)), both resolved between samples;
  the engulfment age is a row of its own, and a planet engulfed first never counts as locked.
  Readouts interpolate within it; the continuously habitable zone scans rows in
  the window. The top view eases its scale towards the outer edge or the planet (3 s⁻¹), but jumps
  when the track or distance changes. The timeline window is the whole life, or from 90 % of the
  main sequence when zoomed; playback crosses the window in 40 s.
- **Escape swarm.** 160 molecules, velocity-Verlet in r'' = −1/(2r²) with time scaled so a
  typical hop takes 1.6 s; molecules returning to the surface are relaunched with a fresh speed,
  escapers are counted at r = 3 R, and bound molecules crossing 3 R have their speed reversed there so
  the swarm does not thin out. Any change of gas, speed or temperature restarts the swarm.
  `log10FractionFasterThan` switches to the asymptotic form above λ = 600 to stay finite.
- **Planet data extracted, not fetched.** `scripts/extract-planets.ts` reads ExoplanetsDatabase's
  snapshot from the sibling checkout and fails if the snapshot lacks limit flags, so a stale
  upstream snapshot cannot silently turn bounds into measurements.
- **Vendored stellar tracks.** `src/common/model/data/shzStars.ts` is copied from HabitableZones
  (one 480 KB line) and excluded from Biome; do not reformat it.
- **Strings bound to text.** Never set `.string` on a `Text`/`RichText` created from a localized
  `StringProperty`: it writes through to the shared property. Value labels start from `""`.

- **Chart placement.** Views place a chart by its `x` (the plot's own left edge), not `left`, which
  includes the axis labels and changes with them.
- **Log sliders** round to the readout's figures and then move to the rounded value
  (`createLogarithmicProxy`), so slider and readout always agree and Reset All moves both. The step
  must stay larger than the rounding.
- **Decimal marks** come from `units.decimalSeparator` through `formatSignificant` and
  `formatTickValue`. Anything that shows their output must depend on that Property
  (`unitDependencies()` includes it).

## Testing

- `tests/physics.test.ts` pins the numbers quoted in `model.md` (T_eq, τ for the planets, IAPWS
  check values, Kopparapu distances for the Sun, the Sun's track, lock times, Jeans escape, the
  shoreline classification of the Solar System).
- `tests/screenModels.test.ts` exercises each screen model (presets, settling, history, CHZ,
  playback, molecule escape); `tests/TimeModel.test.ts` covers the shared clock.
- `tests/memory-leak.test.ts` checks disposal and garbage collection of `TimeModel`, rebuilt Zone
  Edges planet radio groups, and `StarNode` (the five screen models and views live for the lifetime
  of the sim).
- `tests/viewRegressions.test.ts` keeps the timeline and localized strings alive while checking
  that replaced milestone labels are collected, and checks extreme temperatures against the real
  history chart and the thermometer's supported range. It also checks chart placement against the control
  panels, the zoomed luminosity curve, log-slider steps and reset, slider value text, and the Aging Star
  responses.
