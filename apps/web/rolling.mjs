// Local coordinates: +X right, +Y up, forward -Z. Positive distance moves forward.
// For another basis, compute the axis as roadNormal cross forward, or reverse sign.
export function rollAngle(distance, radius, sign = -1) {
  if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(distance) || ![-1, 1].includes(sign))
    throw new RangeError('Check signed path distance, wheel radius and direction')
  return (sign * distance) / radius
}
export function setRoll(pivots, distance, radius, sign = -1) {
  const angle = rollAngle(distance, radius, sign)
  for (const p of pivots) if (p) p.rotation.x = angle
  return angle
}
