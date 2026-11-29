# Accessibility

YIIYA is a voice-first creative studio on the web: you describe an object by voice or text, or give it a reference photo, and it generates a 3D asset you can preview, share and export. Our goal is for the studio, the landing page, the photo studio and the share viewer to meet WCAG 2.2 Level AA. That is a target we are working toward, not a claim that YIIYA conforms today.

## Where things stand

Last reviewed: 2026-11-29.

This review was a code review of `app/`, `components/`, `styles/`, `public/photo-lab/` and the speech hook in `lib/use-speech-interpreter.ts`, plus a fetch of the live site at https://yiiya.vercel.app. The live fetch returned converted text, not raw HTML. It confirmed the page title, the viewport setting and the main heading, but the `lang` attribute and landmarks were checked in code only. No screen reader pass (NVDA, JAWS, VoiceOver, TalkBack), no keyboard-only pass, no voice control test and no browser zoom test has been done yet.

## Supported environments

- **Web only.** Next.js 14 (`package.json`), deployed on Vercel. There is no `browserslist` override, so builds use Next.js's default browser targets (recent Chrome, Edge, Firefox, Safari and Opera).
- **Desktop and phone browsers.** The studio switches layout for touch screens (`(pointer: coarse)` in `components/yiiya-workspace.tsx:315`), and `/capture` and `/scan/[sessionId]` are built for a phone camera.
- **3D needs WebGL.** The studio preview uses three.js through React Three Fiber (`components/scene-canvas.tsx`). The share page `/view` uses Google's `<model-viewer>` (`app/view/viewer.tsx`), with AR modes `webxr`, `scene-viewer` (Android) and `quick-look` (iOS).
- **Voice needs the Web Speech API** (`SpeechRecognition` or `webkitSpeechRecognition`, `lib/use-speech-interpreter.ts:46`). Browsers without it, such as Firefox, use typed input.
- **Input.** Mouse, touch, keyboard and microphone. No assistive technology has been tested yet (see above).
- **Dark theme only** (`color-scheme: dark` in `app/globals.css`).

## Known limitations

Ordered by impact.

1. **The studio's 3D preview can only be inspected with a mouse or touch.** Keyboard and screen reader users cannot turn, zoom or explore a generated model in the studio. The canvas has no accessible name or text description, and the orbit control has no keyboard handling and no on-screen buttons. Where: `components/scene-canvas.tsx:972-1009`. Workaround: share the asset and open its `/view` link. That page uses `<model-viewer>` with camera controls and `alt` set to the asset name (`app/view/viewer.tsx:111-116`), which its authors document as keyboard operable. We have not tested that here. You can also download the GLB, OBJ or STL file and open it in another tool.
2. **Most secondary text is too faint to read.** Low vision users, and anyone in bright light, will struggle with hints, captions, status lines and small buttons. On the `#050505` background, `text-zinc-600` measures 2.64:1 (30 uses), `text-zinc-700` measures 1.95:1 (21 uses) and `text-zinc-500` measures 4.22:1 (26 uses), all below the 4.5:1 needed for body text. A lot of text is also very small: 32 uses of `text-[8px]` and 31 of `text-[9px]`. Examples: the landing intro (`app/landing-page.tsx:49`), the "Try one" label (`:71`), the feature descriptions (`:96`), the Cancel and Remove buttons in the studio (`components/yiiya-workspace.tsx:654`, `:700`) and the asset history arrows (`:880-893`). Workaround: browser zoom works, because the viewport does not block it.
3. **Keyboard users cannot attach a reference photo in the studio.** The "Choose a reference photo" area is a clickable `div` with no role or tab stop, and its file input is hidden with `display: none`, so it cannot be reached by Tab. Where: `components/yiiya-workspace.tsx:606-618`. Workaround: the "Build from two photos" link (`:666`) opens the photo studio, whose file inputs are labelled and keyboard operable (`public/photo-lab/index.html:5-6`).
4. **Motion keeps going when reduced motion is on.** People who get dizzy or distracted by motion will still see movement in 3D. A CSS rule turns off CSS animation and transitions (`app/globals.css:150`), and the landing carousel checks the setting (`components/landing-character-cast.tsx:559`). However, three.js loops ignore it: generated objects that spin, float or pulse (`components/scene-canvas.tsx:449-470`), the spinning placeholder text (`components/scene/typographic-placeholder.tsx:71`) and the particle effect (`components/scene/particle-dissolve.tsx:50`). The share viewer also starts rotating at once (`app/view/viewer.tsx:116-117`). Workaround on `/view`: dragging the model stops the rotation.
5. **Generation progress is not announced.** Screen reader users are not told when a model starts generating, finishes or fails, except for the final failure panel. The progress overlay and the "Generating…" hint have no live region. Where: `components/yiiya-workspace.tsx:696`, `:812-822`. When voice is not supported, the notice appears only in the activity log (`lib/use-speech-interpreter.ts:340`).
6. **Settings and Sign in open without focus moving to them.** Keyboard and screen reader users stay behind the overlay. These panels have no dialog role, no focus trap and no Escape key. Where: `components/settings-sheet.tsx:43`, `components/auth/auth-sheet.tsx:26`.
7. **The sign-in email field has no label.** It has only placeholder text, and its error message is not announced. Where: `components/auth/auth-sheet.tsx:54-62`. The Hugging Face token field in Settings is labelled (`components/settings-sheet.tsx:64`).
8. **Focus is hard to see on text fields.** The fields remove the browser outline and only lighten their border, for example from zinc-800 to zinc-600 on a zinc-900 field (`components/settings-sheet.tsx:91`, `components/auth/auth-sheet.tsx:60`, `components/yiiya-workspace.tsx:734`). The microphone icon is zinc-600 on zinc-900, which is 2.29:1 (`:721`).
9. **Previous generations are hard to reach by keyboard.** Asset history cards are clickable `div`s (`components/yiiya-workspace.tsx:131`). Workaround: the Previous and Next asset buttons (`:884`, `:891`) or Ctrl+Z and Ctrl+Shift+Z step through the same history.
10. **The studio and library pages have no main landmark or top-level heading,** so screen reader users cannot jump to the content (`components/yiiya-workspace.tsx`, `app/library/page.tsx`). Neither page sets its own title.

## What already works

- Voice is never the only way in. The studio has a typed prompt field labelled "Describe a 3D asset" and a labelled submit button (`components/yiiya-workspace.tsx:728-738`). The landing page offers example prompts as real buttons (`app/landing-page.tsx:76`), and the photo studio takes photo files.
- The page language is set (`<html lang="en">`, `app/layout.tsx:36`). The live landing page has a title, an `h1` and a viewport that allows zoom (`width=device-width, initial-scale=1`, no `maximum-scale`).
- The landing page uses `main`, `header`, `section` and `footer` (`app/landing-page.tsx:29-117`).
- The landing 3D carousel has a text name for the current character, labelled Turn, Previous and Next buttons, `aria-pressed` on the character choices and a polite live region (`components/landing-character-cast.tsx:657-746`).
- All 11 `<img>` elements in `app/` and `components/` have an `alt` attribute.
- The photo studio (`public/photo-lab/index.html`) has `lang`, `main`, an `h1`, labelled file inputs, a visible focus ring (`studio.css:23`) and a status line with `aria-live`.
- Error messages on the error, library, viewer and download screens use `role="alert"`.
- Studio prompt buttons are at least 44 px on touch screens (`min-w-11 min-h-11`).

## Expectations for contributors

These apply to people and to coding agents changing any page or component.

- Run `npm run lint`, `npm run typecheck` and `npm test` before opening a pull request. CI runs all three, plus the build, on every pull request (`.github/workflows/ci.yml`). Lint uses `next/core-web-vitals`, which includes only a few `jsx-a11y` rules (such as alt text and valid ARIA). It will not catch most problems above.
- `lib/critic/a11y-guard.ts` checks the websites YIIYA generates, not the studio's own interface.
- Use `<button>` or `<a>` for anything clickable, never a `div` or `span` with `onClick`. Do not hide a file input with `display: none`; keep it focusable.
- Do not remove the focus outline unless you add a replacement with at least 3:1 contrast. The `.yiiya-micro-button:focus-visible` rule in `app/globals.css:114` is the pattern to follow.
- Keep text at 4.5:1 or better on `#050505`. On that background, `zinc-400` (7.95:1) passes and `zinc-500` and darker fail. Avoid text under 12 px.
- Any new three.js or JavaScript animation must check `prefers-reduced-motion`. The CSS rule does not reach it.
- Every 3D view needs a text description, and keyboard or button controls for any rotate or zoom it offers.
- Put async status (generating, done, failed) in a `role="status"` or `aria-live` region.
- Tab through the changed screen in a browser, check that focus is always visible, and say in the pull request whether you tried a screen reader.
- No axe, Lighthouse or Playwright accessibility checks are set up yet.

## Reporting a barrier

If something in YIIYA is hard or impossible to use, open an issue at https://github.com/solomonake/yiiya/issues and add the `accessibility` label. If the label is not offered yet, put "Accessibility" at the start of the issue title.

You do not need to tell us about any disability. Screenshots or recordings help but are optional. These details help us find the problem:

- what you were trying to do, and on which page (landing, studio, photo studio, share viewer, library, phone capture)
- what happened, and what you expected
- the browser and its version, and the device and operating system
- any assistive technology or setting you use (screen reader, voice control, zoom, reduced motion, high contrast) and its version
- whether you were using voice, typing or a photo

## How we respond

YIIYA has one maintainer, so we keep this simple:

- We acknowledge a report within 5 business days.
- Barriers that stop someone creating, viewing or exporting a model are fixed before smaller issues.
- We keep the issue updated with what we found and when a fix is planned.
- When a fix ships, we ask the reporter to confirm it works for them before closing the issue.

## Ownership

This statement is maintained by the repository owner, SRL Studio. It is reviewed whenever user interface changes ship, and at least every 6 months. The next review is due by 2027-05-29.
