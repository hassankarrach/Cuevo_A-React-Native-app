# Priority follow-up: interactive settings inside AI view

Recorded: 23 December 2026.
Status: user-requested idea for later implementation; not implemented or verified by this note.

## Reminder for the next agent

Bring this idea back to Hassan when resuming AI view or related UI development, and before finalizing the demo's AI-view claims. This is a saved project reminder, not a scheduled notification. Do not implement it automatically while the active task is demo scripting.

## Requested behavior

When a user asks to change a setting in the AI chat, render the relevant interactive section from the normal Settings page directly in the conversation. The user edits the actual controls there, instead of receiving instructions to navigate through Profile to Settings.

Reuse the same setting component and behavior as the normal page: its current value, controls, validation, saving and feedback. A change made in chat must appear in the normal Settings view, and vice versa. The assistant surfaces the editor in response to intent; the user makes the change through the rendered controls.

The broader design principle is an interface assembled around the user's request using the app's existing interactive components, rather than fixed default sections or text-only responses. Room and playlist discovery are part of Hassan's existing AI-view concept; this note specifically adds editable Settings sections as a future extension. Inspect current code before claiming which capabilities already exist.

AI view is currently an optional mode opened through the AI button. Do not imply chat is the app's initial or only interface. Hassan's wider idea about future UI/UX may inspire the demo, but it is distinct from Cuevo's current entry flow.

## Later implementation review

- Select an existing setting with Hassan and inspect its current component and state/API path.
- Share or extract that section for both Settings and chat, preserving existing persistence and validation.
- Map supported chat requests to known app components; use current authorized app state for their values.
- Verify both entry points stay in sync and retain useful loading, error and retry behavior.

## Demo connection

Include the settings example in the hook's concept. Until implemented and checked, phrase it as an intended extension or hypothetical capability, not a completed feature. The [approved opening](CUEVO_DEMO_SCRIPT.md#opening--approved) now includes this example. Preserve the approved narration, but complete and verify the feature before presenting it as a working demonstration. See [demo decisions](CUEVO_DEMO_VIDEO_HANDOFF.md).
