# Fitness Hub: dashboard

A static web app you install on your iPhone/iPad home screen. It runs entirely in the
browser and reads Supabase directly; the database's row-level security means only your
login can see anything.

- **Today**: recovery ring (WHOOP's green/yellow/red zone) against your 30-day average, HRV,
  resting HR, sleep; step and protein goals with streaks; strain with the last 7 days; your latest
  activity; body composition; and whether WHOOP / Apple Health have synced recently.
  Every number is tappable and opens its chart on Trends.
- **Activity**: every workout as a card (distance/pace/time or time/strain/HR, heart-rate zone bar,
  PR badges), a monthly summary and a sport filter. Tap a card for the full details sheet.
- **Trends**: a chart for each metric over 7 days / 30 days / 90 days / 1 year. Daily metrics show their
  **7-day average** as the main line with each day behind it. Tap or drag to read a day; "Show as table" lists every value.
- **Log**: measurements (with your best and PR celebrations), workouts done without the WHOOP band, and
  your daily goals. Tap a history row to log the same thing again.

Light and dark mode follow the device setting.

## Try it with sample data
```bash
cd dashboard
npm install
npm run demo        # http://localhost:3000, no login, fake numbers
```
Add `?state=loading`, `?state=empty` or `?state=error` to any page URL to see that state.

## Deploy
See [docs/dashboard.md](../docs/dashboard.md): Vercel (free), two environment variables, Add to Home Screen.

## Local development against your real data
```bash
cp .env.example .env.local   # fill in the two Supabase values
npm run dev
```

## Notes
- **Design rules:** `.claude/skills/fitness-ui-system/SKILL.md`. Colours are CSS variables in `app/globals.css`
  (light and dark); shared pieces (buttons, rings, segmented control, states) are in `components/ui.tsx`.
- **Type:** DM Sans for text, DM Mono for small labels and chart axes. DM Sans has no tabular figures, so
  digits (and `, . :`) come from Plus Jakarta Sans through a `unicode-range` font face: every number lines up
  and doesn't jiggle while counting, with no per-element work.
- **Motion:** `components/motion.tsx` (Motion, formerly Framer Motion). Presses, toggles and sliding indicators
  are springs that settle in about 150 ms; one-off reveals (rings filling, lines drawing, numbers counting up)
  take 0.5–1 s. `prefers-reduced-motion` turns movement off and shows final values immediately.
- **Charts** are hand-written SVG (`components/LineChart.tsx`), no chart library. One metric per chart, one axis;
  the 7-day average is the emphasis line and the daily values are grey context.
- Times and "days" use America/Monterrey (`lib/dates.ts`), the same as the database view.
- `public/privacy.html` is the privacy page WHOOP's app form asks for.
- App icons are rendered from `public/icon.svg` by `scripts/make-icons.mjs`.
- Already ran `001_schema.sql` before the goals table existed? Run it again: it's re-runnable.
