# Fitness Hub: dashboard

A static web app you install on your iPhone/iPad home screen. It runs entirely in the
browser and reads Supabase directly; the database's row-level security means only your
login can see anything.

- **Today**: recovery ring (WHOOP's green/yellow/red zone) against your 30-day average, HRV,
  resting HR, sleep; step and protein goals with a food-logging streak; strain with the last 7 days;
  your latest activity; body composition; and whether WHOOP / Apple Health have synced recently.
- **Activity**: every workout as a card (distance/pace/time or time/strain/HR, heart-rate zone bar,
  PR badges for your longest, fastest and hardest session per sport), a monthly summary and a sport filter.
- **Trends**: a chart for each metric over 7 days / 30 days / 90 days / 1 year. Tap or drag on a chart
  to read a day's value; "Show as table" lists every value.
- **Log**: three tabs.
  - *Measurement*: waist, vertical jump, 1 km time, etc. Shows your best and celebrates a new PR.
    Measurements with 2+ entries get their own chart on Trends.
  - *Workout*: sessions done without the WHOOP band (they show up in Activity, marked "added by hand").
  - *Goals*: daily step and protein targets, saved in the `goals` table (defaults 10,000 / 150 g).

Light and dark mode follow the device setting.

## Try it with sample data
```bash
cd dashboard
npm install
npm run demo        # http://localhost:3000, no login, fake numbers
```
Add `?state=loading`, `?state=empty` or `?state=error` to any page URL to see that state.

## Deploy (free) on Vercel
1. **Supabase login:** Authentication → Users → Add user → *Create new user* with your email and a
   password, tick *Auto Confirm User*. (Use this user's UID in `001_schema.sql`.)
2. **Vercel:** vercel.com → Add New → Project → import this GitHub repo.
   - **Root Directory:** `dashboard`
   - **Environment variables** (Supabase → Project Settings → API):
     - `NEXT_PUBLIC_SUPABASE_URL` = `https://<PROJECT_REF>.supabase.co`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the **anon / publishable** key (never the service-role key)
   - Deploy.
3. **Install on iPhone/iPad:** open the Vercel URL in Safari → Share → **Add to Home Screen**.
   Sign in once inside the installed app (it keeps its own login, separate from Safari).

The anon key is designed to be public: without your login it can read nothing, because every
table's policy requires `is_owner()`.

## Local development against your real data
```bash
cp .env.example .env.local   # fill in the two Supabase values
npm run dev
```

## Notes
- Already ran `001_schema.sql` before the Activity/Goals update? Run it again: it's re-runnable and
  adds the `goals` table.
- The look follows `.claude/skills/fitness-ui-system/SKILL.md`: colours are CSS variables in
  `app/globals.css` (light and dark), numbers use Barlow Condensed with tabular figures, and shared
  pieces (buttons, rings, states) live in `components/ui.tsx`.
- Times and "days" use America/Monterrey (`lib/dates.ts`), the same as the database view.
- Charts are hand-written SVG (`components/LineChart.tsx`), no chart library.
- App icons are rendered from `public/icon.svg` by `scripts/make-icons.mjs`.
