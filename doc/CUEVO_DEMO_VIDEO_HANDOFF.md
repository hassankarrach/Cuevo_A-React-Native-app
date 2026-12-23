# Cuevo Demo Video Handoff

Updated: 23 December 2026.

## Approved script — read first

[The demo script](CUEVO_DEMO_SCRIPT.md) is the authoritative narration file. Hassan approved its current opening on 23 December. It supersedes the earlier hook and narration drafts in this document. The latest complete continuation is now saved in that file, including the core music feature, a brief visual walkthrough, Higgsfield MCP and the intended Astra 6.3/Remotion workflow. Final narration is still being refined; script development only. The Settings example requires the deferred feature to be implemented and verified before a real demo.

## Agreed decisions — current source of truth

- Format: a short motion graphics story explaining how Hassan built Cuevo, with technical planning, implementation decisions and selected tool-assisted work.
- Purpose: explain the build process. App screens demonstrate the work; this is not an app advertisement or feature tour.
- Length: keep it as short as possible so viewers finish. The original 30–45 second target is not met by the expanded full draft, which is roughly 2–2.5 minutes. Review pacing and cuts with Hassan rather than silently shortening the approved opening.
- Opening approved: use the exact wording in [the demo script](CUEVO_DEMO_SCRIPT.md#opening--approved). It explains the request-shaped interface, returns to normal mode to show the same components, states Hassan’s design perspective, and introduces his first React Native app.
- Ownership: Hassan built the frontend and client integration; his teammate built the backend. Center Hassan's engineering and creative decisions.
- AI: explain specific assistance, particularly planning and MCP-assisted assets. Do not frame a model as having built the whole app or use the rejected model-led hook.
- UI section: focus on **AI mode** when we reach that part. Hassan will refine this emphasis and what to show as the script progresses; do not invent its scope or implementation now.
- Cartoon promotional clips: show briefly within the asset-creation segment as examples of AI-assisted production. They are supporting material, not the video's main storytelling device.
- Production status: SCRIPT ONLY. Do not edit scenes, generate motion graphics or export video until Hassan explicitly asks to move into production. The mistakenly generated opening artifacts were removed.

## Agreed five-part structure

1. **The opening:** the approved interface concept and app introduction in the script file, with matching normal-mode and AI-mode examples.
2. **Planning the build:** how Hassan broke down the project, chose the structure and used AI to help organize the plan.
3. **Building the frontend:** implementation work and one interesting technical decision; include the AI mode emphasis in the UI portion, with details to be refined together.
4. **Creating assets with AI and MCP:** how Hassan directed and refined artwork and animations, plus a brief look at the cartoon promotional clips. Tie each verified tool to a concrete action and result.
5. **Making this demo:** explain how the build process became the motion graphics video the viewer is watching.

Give most of the time to implementation and concrete tool-assisted work. Keep the hook, planning and ending brief. Refine each section incrementally with Hassan; the structure is agreed, the full narration is not.

## Current opening and continuation

Use [the approved opening and latest full continuation](CUEVO_DEMO_SCRIPT.md). Do not reuse superseded opening drafts. The opening's visual notes record the return from AI mode to normal mode and the settings implementation dependency.

The full continuation now briefly explains collaborative music, accompanies a visual walkthrough of multiple views without listing pages, and moves into planning, frontend implementation, MCP assets and demo production. It credits Lottie Creator MCP and, as specified by Hassan, Higgsfield MCP for the cartoon clips. The intended demo production credit is Astra 6.3 with Remotion. Resume by reviewing this draft with Hassan; the earlier generic React-learning paragraph was not selected.

## Evidence and references still to confirm

- Recover the full MCP inventory from the Mac session, each tool's actual contribution, and visible before/after evidence. Lottie Creator use is documented; the earlier gradient-through-MCP claim needs verification.
- Hassan identified Higgsfield MCP for the cartoon clips. Choose the actual in-app and demo excerpts and match them to that contribution.
- OpenDesign (https://open-design.ai/) is the reference platform Hassan recalled from the Mac session. Its local installation and actual use for this edit are not verified. Keep reference platforms distinct from MCP integrations and rendering tools.
- Intended demo workflow: Astra 6.3 with Remotion, as requested by Hassan. Existing studies are reusable material; production has not started and still requires a new request.
- Refine the AI mode/UI segment with Hassan before writing detailed claims or narration about it.

## Earlier direction — retained for historical context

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
