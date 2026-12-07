# Porting the zip design to Expo React Native

Source of truth: the design zip `madrati-learning-hub-main (3).zip` (web prototype). The goal is a **100% exact** copy
of every screen: same sizes, radii, shadows, fonts, icons, colours, spacing, tabs, drawers, wording.

## Where things are

| What | Where |
|---|---|
| Zip CSS (all rules, oklch vars) | `.design-ref/madrasti.css` |
| Zip JS split **per function** (render functions, drawers, handlers) | `.design-ref/pages/<function>.js`, list in `pages/_INDEX.txt` (220 functions). Page maps/consts (`roleInfo`, `nav`, `selfPages`, `tutorStudentPages`, `staffDrawer`, `tutorDrawer`, mock data like `children`) are in `.design-ref/madrasti.js` – Grep for them. |
| Zip activities JS | `.design-ref/madrasti-activities.js` |
| Zip running in a browser | `http://localhost:5599/index.html` (global fns: `switchRole('teacher')`, `go('classes')`, `openDrawer('message')`, `selectChild('layla')`, `state`, `setTheme('dark')`…). Drive it with `browser_cdp` `Runtime.evaluate`. |
| RN tokens (already generated from the CSS) | `apps/mobile/src/theme/designTokens.ts` via `useTheme().colors` (light + dark) |
| Fonts | global patch in `src/theme/fonts.ts`: plain `<Text>` already uses Plus Jakarta Sans / IBM Plex Sans Arabic. Headings (h1/h2/kpi value) use `fontFamily: "BricolageGrotesque_700Bold"` (LTR) – see `ui.tsx` `Title`, `SectionHead`, `Kpi`. |
| Icons | `src/components/icons/Icon.tsx` (`<Icon name size color strokeWidth/>`, names from the zip's `I` object; 39 icons). Never use lucide for design screens. |
| UI kit (zip components) | `src/components/ui.tsx`: `Screen, Eyebrow, Title, Subtitle, Card(pad), Hero, Kpi, ListItem, Chip, SectionHead, QuickTile, Button(size md/lg), Segment, Field, Empty, Avatar, ProgressBar, Ring`, `useShadow`, `toneColors`. `src/components/parts.tsx`: `ChildCard, ContextCard, Greeting, Section, stripStyle`. `HeroBackdrop` = `.hero` gradient/glow/dots. |
| Reference port | `src/screens/parent/ParentHome.tsx` (+ mock data in `src/dev/preview/parent.tsx`) |
| Browser preview (mock data, no login) | `http://localhost:8081/design-preview?role=<parent|teacher|tutor|student|self|tutorstudent>&page=<key>&theme=dark&rtl=1` (Expo web dev server, already running; hot reloads). |

## Rules for a screen

1. **Presentational**: `src/screens/<role>/<Screen>.tsx` takes everything (data + handlers + strings) through typed props. No API calls, no `useAuth` data fetching, no navigation inside. Later the app (`app/(app)/index.tsx`) feeds it real data; the preview feeds it the zip's mock data. Keep prop types close to what the real API returns (see `src/api/*.ts`, `app/(app)/index.tsx`).
2. **Exact**: copy every number from `madrasti.css` (padding, gap, radius, font-size, weight, letter-spacing, shadow, border) for each class the page uses. Read the page's JS string for structure and every label. Do not "improve" or substitute. Wording is the zip's English text, passed through a `labels` prop with the zip text as default (see ParentHome) so i18n can be applied afterwards.
3. Use design tokens via `useTheme().colors` only (no hard-coded hex except where the CSS itself has a literal). Check dark mode too (`&theme=dark`).
4. Layout must work RTL: use `flexDirection: "row"` (auto-flips under RN RTL), `marginStart/End`, `paddingStart/End`, `start/end` instead of left/right.
5. Interactive things in the zip (toggles, swipe rows, segments, drawers, toasts, pickers) must behave the same. Use the `Switch` toggle for boolean controls (never checkboxes – project rule). Drawers: compose the content as a component (`src/screens/<role>/<Name>Drawer.tsx`) – the shared `Drawer` shell is restyled by the shared agent; just render the content (`.drawer-body`) and footer buttons.
6. Mock data in `src/dev/preview/<role>.tsx` = the zip's mock data verbatim. Register each page: `pages.<key> = { tab: "<bottom-nav tab id>", render: () => <Screen .../> }`. Use keys that mirror zip page names (`home`, `classes`, `attendance`, `homework`, `progress`, `more`, ...). Drawers can be pages too (`drawer-message`, rendered inline in a bordered container is fine for review).
7. Only touch YOUR files: `src/screens/<your role>/**`, `src/dev/preview/<your role>.tsx`. Do **not** edit `ui.tsx`, `parts.tsx`, `Icon.tsx`, `HeroBackdrop.tsx`, `theme/*`, `app/**`, `AppHeader`, `BottomNav`, `Drawer`, `LiveKit` anything, another role's files. If a shared primitive is missing/wrong, build a local variant in your role folder (`src/screens/<role>/parts.tsx`) and list the issue in your final report.
8. Never touch LiveKit code (`LiveClassroomPanel`, `src/livekit*`, `@livekit/*` packages). Live-class **screens' chrome** (cards, buttons, lists around the room) are ported; the room itself is not.
9. Verify: run `npx tsc --noEmit -p apps/mobile` (only pre-existing errors allowed: quran-webview, quran.tsx `dir`, FreelancerClassesPanel style, QuranStudentPanel absoluteFillObject) and compare in the browser side by side with the zip (open your own tab with `browser_tabs new`, `browser_lock`; zip at :5599, preview at :8081; same width ~390px). Fix visible differences (spacing, sizes, colours, icons) until they match. Screenshots at the same viewport are the acceptance test.
10. Commit nothing; the lead commits.

Report at the end: files created, pages registered (role/page keys), anything in the zip you could not reproduce exactly and why, shared-primitive issues found.
