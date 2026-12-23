# Cuevo demo script

Updated: 23 December 2026.

This is the authoritative narration file. The opening below is approved by Hassan. The complete continuation below is the latest working draft, saved at Hassan’s request; its final wording remains open to refinement. See [demo decisions and production handoff](CUEVO_DEMO_VIDEO_HANDOFF.md) for the agreed direction and constraints.

## Opening — approved

“Today’s apps organize the screen into sections for you to browse. What if your next request shaped that screen instead?

Looking for what the app offers? Its own interactive components appear on your screen, organized around your request. Ready to take action? Tell the AI what you want to do. Need to change a setting? The relevant controls appear, ready for you to edit.

It’s the same content, controls, and functionality you’d find by browsing the app yourself—brought together around what you asked for.

I think this is where app interfaces are heading: shaped by what you need, in the moment.

This is my first React Native app, Cuevo. Here’s how I’m exploring that idea.”

## Opening visual notes — for later production

- Start with the normal app view and its existing sections.
- Show AI mode returning the app's room/playlist components while the narration stays general.
- Illustrate request-driven actions and the relevant editable Settings section. Settings in AI view is planned work: see [the priority feature follow-up](AI_VIEW_SETTINGS_FOLLOWUP.md). Script approval does not verify feature completion; implement and check it before presenting a real demonstration.
- On “It’s the same content…”, return to normal mode and show the matching components in their usual locations.
- AI view is currently optional, reached through the AI button. The wider main-view concept is Hassan's design perspective; do not imply that Cuevo currently opens into chat.
- No production is authorized yet: script development only.

## Continuation — latest full draft

“Cuevo is about choosing music together. People suggest tracks, vote on what plays next, and build shared playlists.

From discovering music spaces to joining a session and shaping its queue, I wanted the experience to feel connected. The AI view adds another way to access those same interactions.

The challenge was making both views work as one app. The goal: shared components, shared data, and consistent actions.

I started by mapping the screens, state, and API calls, using AI to help organize the plan. Then I built the frontend step by step and connected it to my teammate’s backend.

For the AI view, I had to think beyond response text: which component should appear, what data does it need, and what should happen when the user interacts with it?

The visual side had its own workflow. I used Lottie Creator through MCP for animations, and Higgsfield through MCP to create the short cartoon clips used inside the app and in this demo.

Those tools helped me explore the assets, review the results, and refine what fit the interface.

And this video brings that workflow full circle: I’m working with Astra 6.3 through Remotion to turn the build process into motion graphics.

That’s Cuevo: my first React Native app, and a way to explore interfaces shaped around what people need.”

## Continuation decisions and later production notes

- Briefly explain the core application: collaborative music suggestions, votes deciding what plays next, and shared playlists.
- Move visually through multiple views, including discovery, a room/session and its queue, and playlists. Do not narrate a page-by-page inventory or turn the piece into an app advertisement.
- Keep AI mode prominent, connecting it to the same components and actions visible in normal mode.
- Hassan identified Higgsfield MCP as the tool to credit for the cartoon clips used in the app and demo. Lottie Creator MCP remains the animation credit. Select the actual artifacts for each contribution before production.
- Hassan wants the demo-production section to credit Astra 6.3 with Remotion. This is the intended workflow, not a claim that the demo has already been produced. Script work does not authorize switching models, editing scenes or exporting video.
- Cartoon clips remain a brief supporting segment. Center Hassan’s engineering and creative decisions; credit the teammate’s backend.
- The opening’s Settings editor remains a deferred implementation dependency; see [the saved feature reminder](AI_VIEW_SETTINGS_FOLLOWUP.md).

## Timing and next step

Keep the complete video concise. The earlier 30–45 second target was provisional; this expanded draft is substantially longer, roughly 2–2.5 minutes depending on narration and pauses. Time a read-through before deciding what to cut. Preserve the approved opening unless Hassan requests changes.

Resume by reviewing this complete script with Hassan and refining the sections he selects. Do not start editing, rendering or implementing the settings idea yet.
