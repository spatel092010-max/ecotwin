// One isolated storm, an empty tank, no inflow from outside the selected area.
export function waterBalance(areaM2, depthMM, fraction, capacityL) {
  if (![areaM2, depthMM, fraction, capacityL].every(Number.isFinite) ||
      Math.min(areaM2, depthMM, fraction, capacityL) < 0 || fraction > 1)
    throw new RangeError('Invalid water balance input')
  const rainfall = areaM2 * depthMM
  const retained = rainfall * fraction
  const stored = Math.min(capacityL, rainfall - retained)
  return { rainfall, retained, stored, overflow: rainfall - retained - stored }
}
