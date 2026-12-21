# Submission asset cleanup — 2026-12-21

Removed 119 tracked files totaling 137,163,775 bytes (130.8 MiB) from the working tree. Git history retains them; historical clone size does not change.

Scope: all tracked repository media, fonts, vector assets, and animation data, excluding backend-owned files. Checked mobile, web, app configuration, scripts, and runnable design projects. Removed root originals/duplicates, unused mobile assets and font weights, loose reference videos, unused design exports, story/concept artwork, and retired artwork prompts.

Retained assets with executable consumers, including Remotion's dynamically selected illustration/screenshot families, unquoted preview CSS font URLs, and web's recursive cover JPG loader. Kept font/icon licenses, cover attribution metadata, and submission/reference documents. Backend media inventory contains an evaluation PDF; no backend changes are needed for this asset cleanup.

Historical design notes may name deleted assets; these are not runtime consumers. Runnable design previews retain their input assets. Generated video/sheet outputs can be recreated from their scripts.

Validation: deleted-asset reference inspection and `git diff --check`. Mobile typecheck/lint and web build could not run because dependencies are absent; both `npm ci --ignore-scripts` attempts failed with npm “Exit handler never called!”. Build and device smoke checks remain required.

## Removed files

| Path | Bytes |
| --- | ---: |
| `Animated_illustrated_poster_loop_30d0f9ce.mp4` | 3735537 |
| `Animated_illustrated_poster_loop_4056d4f2.mp4` | 2927097 |
| `Animating_illustrated_poster_sea…_24e180d7.mp4` | 3869010 |
| `art.png` | 1689836 |
| `colorflow-animation.mp4` | 3052863 |
| `colorflow-cuevo-final.mp4` | 2607480 |
| `mobile/assets/account-menu/ask-question.png` | 5993 |
| `mobile/assets/account-menu/exit.png` | 5539 |
| `mobile/assets/account-menu/full-moon.png` | 11386 |
| `mobile/assets/account-menu/gender-neutral-user.png` | 7310 |
| `mobile/assets/account-menu/music-library.png` | 6307 |
| `mobile/assets/account-menu/radio.png` | 8244 |
| `mobile/assets/account-menu/settings.png` | 10975 |
| `mobile/assets/account-menu/sun.png` | 9411 |
| `mobile/assets/android-icon-background.png` | 17549 |
| `mobile/assets/android-icon-foreground.png` | 78796 |
| `mobile/assets/android-icon-monochrome.png` | 4140 |
| `mobile/assets/animations/cuevo-turntable-preview.gif` | 5106201 |
| `mobile/assets/brand/cuevo-app-icon-concept.png` | 1172151 |
| `mobile/assets/brand/cuevo-app-icon-orange-v2.png` | 1511289 |
| `mobile/assets/brand/cuevo-app-icon-orange.png` | 1469920 |
| `mobile/assets/decorations/login-ribbon.png` | 420901 |
| `mobile/assets/fonts/clash-grotesk/ClashGrotesk-Bold.otf` | 37816 |
| `mobile/assets/fonts/clash-grotesk/ClashGrotesk-Extralight.otf` | 37428 |
| `mobile/assets/fonts/clash-grotesk/ClashGrotesk-Light.otf` | 37672 |
| `mobile/assets/fonts/clash-grotesk/ClashGrotesk-Medium.otf` | 37648 |
| `mobile/assets/fonts/clash-grotesk/ClashGrotesk-Regular.otf` | 37660 |
| `mobile/assets/fonts/lufga/Lufga-BlackItalic.otf` | 70356 |
| `mobile/assets/fonts/lufga/Lufga-BoldItalic.otf` | 70568 |
| `mobile/assets/fonts/lufga/Lufga-ExtraBold.otf` | 70028 |
| `mobile/assets/fonts/lufga/Lufga-ExtraBoldItalic.otf` | 70724 |
| `mobile/assets/fonts/lufga/Lufga-ExtraLight.otf` | 67628 |
| `mobile/assets/fonts/lufga/Lufga-ExtraLightItalic.otf` | 68944 |
| `mobile/assets/fonts/lufga/Lufga-Italic.otf` | 69012 |
| `mobile/assets/fonts/lufga/Lufga-Light.otf` | 68204 |
| `mobile/assets/fonts/lufga/Lufga-LightItalic.otf` | 69320 |
| `mobile/assets/fonts/lufga/Lufga-MediumItalic.otf` | 70032 |
| `mobile/assets/fonts/lufga/Lufga-SemiBoldItalic.otf` | 69772 |
| `mobile/assets/fonts/lufga/Lufga-Thin.otf` | 66096 |
| `mobile/assets/fonts/lufga/Lufga-ThinItalic.otf` | 67992 |
| `mobile/assets/illustrations/cuevo-forgot-password.png` | 1390151 |
| `mobile/assets/illustrations/cuevo-intro-discover-illustrated.png` | 1961438 |
| `mobile/assets/illustrations/cuevo-intro-discover.png` | 1829976 |
| `mobile/assets/illustrations/cuevo-intro-playlists-illustrated.png` | 1953629 |
| `mobile/assets/illustrations/cuevo-intro-playlists.png` | 1783144 |
| `mobile/assets/illustrations/cuevo-intro-vote-illustrated.png` | 2147693 |
| `mobile/assets/illustrations/cuevo-intro-vote.png` | 1951303 |
| `mobile/assets/illustrations/cuevo-listening-together-illustrated.png` | 2592273 |
| `mobile/assets/illustrations/cuevo-listening-together.png` | 2641209 |
| `mobile/assets/illustrations/cuevo-plus-perspective.png` | 2518578 |
| `mobile/assets/illustrations/cuevo-plus-reaching-high-angle.png` | 941014 |
| `mobile/assets/illustrations/cuevo-plus-sharing.jpg` | 655427 |
| `mobile/assets/illustrations/playlist-header-evergreen.svg` | 2633 |
| `mobile/assets/illustrations/playlist-header-plum-magic.svg` | 4255 |
| `mobile/assets/navigation/home.png` | 4906 |
| `mobile/assets/navigation/music-library.png` | 4778 |
| `mobile/assets/navigation/radio.png` | 6561 |
| `mobile/assets/splash-icon.png` | 17547 |
| `mobile/assets/videos/cuevo-home-collaboration-poster.jpg` | 33044 |
| `mobile/assets/videos/cuevo-home-collaboration.mp4` | 1330361 |
| `mobile/assets/videos/cuevo-intro-discover-loop-trimmed.mp4` | 2453926 |
| `mobile/assets/videos/cuevo-intro-discover-loop.mp4` | 3869010 |
| `mobile/assets/videos/cuevo-intro-playlists-loop-trimmed.mp4` | 2274846 |
| `mobile/assets/videos/cuevo-intro-playlists-loop.mp4` | 3735537 |
| `mobile/assets/videos/cuevo-intro-vote-loop-trimmed.mp4` | 1654126 |
| `mobile/assets/videos/cuevo-intro-vote-loop.mp4` | 2927097 |
| `mobile/assets/videos/cuevo-room-gradient-poster.jpg` | 46493 |
| `mobile/assets/videos/cuevo-room-gradient.mp4` | 3052863 |
| `mobile/assets/animations/cuevo-room-turntable-draft.json` | 35438 |
| `Adult_friends_assembling_record_…_441f7f17.mp4` | 5243728 |
| `design/motion/remotion-studio/public/cuevo-get-started-eased.mp4` | 2074624 |
| `design/motion/remotion-studio/public/cuevo-get-started-manual.mp4` | 2080026 |
| `design/motion/remotion-studio/public/cuevo-get-started-quick.mp4` | 2070214 |
| `design/motion/remotion-studio/public/cuevo-get-started.mp4` | 694376 |
| `design/motion/remotion-studio/public/reference-hands-placeholder.png` | 210664 |
| `design/story/Baby_pigeons_in_nest_d712cdc9_2K.jpg` | 417638 |
| `design/story/Character_turnaround_sheet_design_14fac4ca_2K.jpg` | 334150 |
| `design/story/Character_turnaround_sheet_of_cr…_16c441a1_2K.jpg` | 367650 |
| `design/story/Character_turnaround_sheet_of_sk…_6ba9993c_2K.jpg` | 331019 |
| `design/story/Delivery_character_turnaround_sheet_89bdf483_2K.jpg` | 424713 |
| `design/story/Girl_turnaround_sheet_on_scooter_08fb668a_2K.jpg` | 354349 |
| `design/story/Pigeon_character_turnaround_sheet_edc79111_2K.jpg` | 263518 |
| `design/story/scenes/Animated_pigeon_steals_record_9d69aa7c.mp4` | 4547889 |
| `design/story/scenes/Character_walking_down_street_385530db.mp4` | 1784793 |
| `design/story/scenes/Cuevo Guy Animated Video Shot.mp4` | 1366167 |
| `design/storyboards/shared-rhythm/01-pass-your-choice.png` | 1976835 |
| `design/storyboards/shared-rhythm/02-build-together.png` | 2221107 |
| `design/storyboards/shared-rhythm/03-share-the-rhythm.png` | 2050957 |
| `mobile/Man_introducing_company_work_944885ed.mp4` | 2293897 |
| `mobile/assets/decorations/login-ribbon.svg` | 806 |
| `mobile/assets/icon.png` | 393493 |
| `mobile/assets/illustrations/cuevo-plus-reaching-original.png` | 1120409 |
| `mobile/assets/illustrations/cuevo-plus-reaching.png` | 765287 |
| `mobile/assets/illustrations/orb.gif` | 8100389 |
| `mobile/assets/mascot/cuevo-cat-concept-v1.png` | 2570750 |
| `mobile/assets/mascot/cuevo-cat-concept-v2.png` | 2028798 |
| `mobile/assets/mascot/cuevo-cat-concept-v3.png` | 1902340 |
| `mobile/assets/mascot/cuevo-cat-intro-listening-v1.png` | 1650489 |
| `mobile/assets/mascot/cuevo-ink-cat-concept-v1.png` | 2407652 |
| `mobile/assets/mascot/cuevo-ink-cat-tall-v2.png` | 2488643 |
| `mobile/demo example.mp4` | 2625307 |
| `design/motion/cuevo-opening/cuevo-opening-v1.mp4` | 746402 |
| `design/motion/cuevo-opening/preview.jpg` | 59716 |
| `design/motion/remotion-studio/public/signup/cuevo-all-set.png` | 1496156 |
| `design/motion/remotion-studio/public/signup/cuevo-mascot.png` | 1741068 |
| `design/motion/remotion-studio/public/signup/cuevo-notifications.png` | 1474587 |
| `design/motion/remotion-studio/public/signup/cuevo-verify-email.png` | 1793439 |
| `mobile/assets/animations/cuevo-room-turntable.json` | 35438 |
| `mobile/assets/illustrations/cuevo-notifications.prompt.txt` | 796 |
| `mobile/assets/illustrations/cuevo-plus-reaching-high-angle.prompt.txt` | 719 |
| `mobile/assets/illustrations/cuevo-plus-reaching-v2.prompt.txt` | 2199 |
| `mobile/assets/illustrations/cuevo-plus-reaching-v3.prompt.txt` | 2127 |
| `mobile/assets/illustrations/cuevo-plus-reaching.prompt.txt` | 1938 |
| `mobile/assets/mascot/cuevo-cat-concept-v1-prompt.txt` | 2308 |
| `mobile/assets/mascot/cuevo-cat-concept-v2-prompt.txt` | 1332 |
| `mobile/assets/mascot/cuevo-cat-concept-v3-prompt.txt` | 1594 |
| `mobile/assets/mascot/cuevo-cat-intro-listening-v1-prompt.txt` | 1890 |
| `mobile/assets/mascot/cuevo-ink-cat-concept-v1-prompt.txt` | 2518 |
| `mobile/assets/mascot/cuevo-ink-cat-tall-v2-prompt.txt` | 2780 |
