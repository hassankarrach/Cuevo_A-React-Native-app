# Cuevo Remotion preview

Current narration: [approved demo opening](../../../doc/CUEVO_DEMO_SCRIPT.md). Creative decisions: [demo handoff](../../../doc/CUEVO_DEMO_VIDEO_HANDOFF.md). These existing motion studies predate the approved opening; they are not the current storyboard. Work remains script-only until Hassan requests production.

Isolated from the mobile application. No backend or mobile dependencies are changed.

Run `npm ci`, then `npm start`. Open http://localhost:4174/Reference-Phone-Opening.

The current opening is three seconds at 60 fps, 1920 × 1080. Both existing composition URLs show the same opening. Cuevo's captured first welcome page sits against a near-white background with subtle orange glows, a large “Better together.” headline behind the phone, and four floating music illustrations. There are no hands or second scene.

`src/OpeningIllustrations.tsx` owns the headline and the independently animated headphones, vinyl, music note and heart. Their transparent source assets and built-in image generation prompts live in `public/illustrations/`. The headphones and vinyl emerge from behind the phone, while the note and heart slide into their foreground positions. The props settle, then accelerate downward with vertical motion blur around two seconds, before the white exit. All motion and blur use Remotion frame time.

`src/ReferenceOpening.tsx` owns the shot. The original reference clip was removed during submission asset cleanup; the implemented motion is preserved in source. `src/phone-motion.ts` now uses continuous analytic translation and rotation instead of interpolating sparse measurements: a fixed-size rigid phone moves toward the camera, turns from −23° through frontal to +17°, keeps drifting through the middle, then accelerates into the white exit at 2.7 seconds. The exit joins with continuous velocity and acceleration. Static model and lighting are memoized; Studio uses 0.7 pixel density for playback, while rendering retains full density. `src/Phone.tsx` owns the phone model, screen geometry, and studio lighting. The unused full-scene hands placeholder was removed.

All animation uses Remotion frame time, following the official [animation](https://www.remotion.dev/docs/animating-properties), [interpolation](https://www.remotion.dev/docs/interpolate), and [ThreeCanvas](https://www.remotion.dev/docs/three-canvas) documentation. Check with `npm run typecheck`, then review playback and scrubbing in Brave.

Preview only: do not render or export video until Hassan explicitly approves.

## Home reveal draft

`Cuevo-Home-Demo` is a 4.5-second follow-on scene. It uses screenshots captured from the signed-in iOS simulator (`public/home-demo/cuevo-home-capture.png` and `cuevo-room-capture.png`). The actual home screen turns in space; its own Plus banner, room tile and navigation strip lift out as layers. The room tile drives a spinning record transition into the actual Cuevo Demo Public Room screen. `Cuevo-Opening-Home` plays the existing three-second phone opening followed by this scene. Captures preserve the simulator's account and room content at capture time. Both compositions remain previews until approved.
