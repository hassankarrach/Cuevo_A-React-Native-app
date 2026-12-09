import {Euler, Vector3} from 'three';

export const CAMERA_DISTANCE = 12;
export const CAMERA_FOV = 34;

/** One continuous dolly and turn, evaluated at Remotion time (seconds).
 * No sampled plateaus, segment easing resets, or animated model scale.
 */
export function phoneMotion(time: number, aspect: number) {
  const t = Math.max(0, time);
  const approach = 1 - Math.exp(-2.6 * t);
  // Cubic onset has zero velocity and acceleration at the join.
  const exit = Math.pow(Math.max(0, t - 1.95) / .78, 3);
  const z = 2.65 * approach + .14 * t + 1.05 * exit;
  const pitch = -.43 + .115 * t + .045 * approach;
  // Cross the front view, exposing first one rail and then the other.
  const yaw = -.40 + .24 * t + .10 * approach;
  const roll = -.035 + .026 * t;
  const rotation = new Euler(pitch, yaw, roll);
  const scale = 1.65;
  const viewHeight = 2 * (CAMERA_DISTANCE - z) * Math.tan(CAMERA_FOV * Math.PI / 360);
  const top = .235 + .036 * t - .025 * Math.sin(Math.PI * t) * Math.exp(-1.5 * t) + .44 * exit;
  const centre = .511 + .008 * Math.sin(t * 1.35);
  const topOffset = new Vector3(0, 2.56 * scale, 0).applyEuler(rotation);
  // Translate a centre-pivoted rigid phone to the shot's framing. Account for
  // the rotated top edge's depth, rather than treating it as a flat picture.
  const topViewHeight = viewHeight - 2 * topOffset.z * Math.tan(CAMERA_FOV * Math.PI / 360);
  const position: [number, number, number] = [
    (centre - .5) * topViewHeight * aspect - topOffset.x,
    (.5 - top) * topViewHeight - topOffset.y,
    z,
  ];
  return {position, rotation: [pitch, yaw, roll] as [number, number, number], scale};
}
