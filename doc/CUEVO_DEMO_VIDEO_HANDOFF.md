# Cuevo Demo Video Handoff

2 December 2026

The LinkedIn demo is a first-person walkthrough of how Hassan built the frontend for his first mobile app as part of a 1337 School project. Use Cuevo’s screens to show the techniques and tools in context. Keep the delivery direct and matter-of-fact. Describe the decisions and show the results so viewers can form their own opinion.

## Voiceover draft

> “Hello, this is Cuevo, my first mobile app. I built it as part of a project at 1337 School. I’ll walk through a few parts of the frontend and show how I built them.”
>
> “On the home screen, the illustration and the shape of the header are separate. I used an SVG mask to clip the artwork. Here’s what each layer looks like on its own.”
>
> “For this gradient, I asked GPT through MCP to [describe the actual change]. After seeing the result, I adjusted [describe the manual edit].”
>
> “I also used MCP to adjust the timing on this Lottie animation. Here it is running in the app.”
>
> “The phone shot at the beginning was made in Remotion.”

Start the voice as the phone comes into view. Show the artwork and mask separately before combining them. For the gradient, show the actual request and before-and-after frames. For Lottie, show the specific timing edit and let the animation play in the app. Return to the Remotion opening for the closing line and leave a beat of music at the end.

The gradient wording and the exact Lottie edit still need to be confirmed against the project artifacts before recording. Keep tool names tied to visible actions. If the cut discusses overall project ownership, credit Hassan’s frontend and client integration and his teammate’s backend work.

## Picture and sound

Combine Remotion shots, recordings of the actual UI, and short illustrated character clips. Use the existing giant-record scene and animated Cuevo posters as references for movement, palette, and character design. Generated scenes can bridge technical beats, for example by having two characters slide together pieces of an illustration before the SVG breakdown. Let the characters communicate through gestures and reactions. The dialogue belongs to Hassan, either recorded directly or delivered with an AI voice in his style. Leave room for the music and picture during transitions.

## Remotion work and review

The editable project is in `design/motion/remotion-studio/`. Run `npm ci` if dependencies are missing, then `npm start`. Review the compositions in Brave at `http://localhost:4174`.

- `Reference-Phone-Opening` and `Cuevo-Opening` are three-second, 1920 × 1080 compositions at 60 fps. The current reference opening has a 3D phone showing Cuevo’s welcome screen, the “Better together.” headline, and four floating music illustrations. The phone turns and moves continuously toward the camera, with the white exit reaching full opacity around 2.7 seconds. The shot uses no hands.
- `Cuevo-Get-Started`, `Cuevo-Sign-Up`, and `Cuevo-Product-Text` are available as additional compositions. Existing Get Started exports are in the studio’s `public/` folder. Select excerpts that support the build story.
- `src/ReferenceOpening.tsx` assembles the opening. `src/phone-motion.ts` controls the path. `src/OpeningIllustrations.tsx` controls the headline and props. `src/Phone.tsx` owns the model and lighting.
- Earlier studies remain in `design/motion/cuevo-opening/` and `design/motion/phone-preview/`. The opening reference is `mobile/demo example.mp4`, especially its first three seconds.

The current opening still needs Hassan’s approval. Review the motion and the white transition in Brave before choosing the final cut. Wait for Hassan’s confirmation before saving or exporting a new video.
