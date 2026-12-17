export interface JoystickVectorResult {
  knobX: number;
  knobY: number;
  moveX: number;
  moveY: number;
  magnitude: number;
}

export const JOYSTICK_DEADZONE = 0.08;
export const JOYSTICK_FULL_SPEED_DEFLECTION = 0.22;

/**
 * Pure joystick deflection solver guaranteeing 100% PC-WASD speed parity at ANY deflection
 * past the ramp threshold — including right on the wheel rim or dragged far outside the control.
 */
export function computeVirtualJoystickVector(
  rawDx: number,
  rawDy: number,
  maxRadius: number,
): JoystickVectorResult {
  const safeRadius = Math.max(16, Number.isFinite(maxRadius) ? maxRadius : 16);
  const dist = Math.hypot(rawDx, rawDy);
  if (!Number.isFinite(dist) || dist <= 1e-4) {
    return { knobX: 0, knobY: 0, moveX: 0, moveY: 0, magnitude: 0 };
  }

  // Always compute unit direction from UNCLAMPED delta so dragging past maxRadius NEVER reduces speed
  const dirX = rawDx / dist;
  const dirY = rawDy / dist;
  const clampedDist = Math.min(dist, safeRadius);
  const knobX = dirX * clampedDist;
  const knobY = dirY * clampedDist;

  const normDist = clampedDist / safeRadius;
  if (normDist <= JOYSTICK_DEADZONE) {
    return { knobX, knobY, moveX: 0, moveY: 0, magnitude: 0 };
  }

  const rescaled = (normDist - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
  const magnitude = Math.min(1, rescaled / JOYSTICK_FULL_SPEED_DEFLECTION);
  return {
    knobX,
    knobY,
    moveX: dirX * magnitude,
    moveY: dirY * magnitude,
    magnitude,
  };
}
