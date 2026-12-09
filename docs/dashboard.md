# 2. Dashboard: the app on your iPhone and iPad

The dashboard is a static website (Next.js) on Vercel's free plan. It runs in your browser and reads
Supabase directly with your login; Supabase's row-level security means nothing comes back without it.
Installed to the home screen it opens full-screen like an app.

## 1. Deploy on Vercel
1. Sign in at [vercel.com](https://vercel.com) with GitHub → **Add New → Project** → import this repo.
2. **Root Directory:** `dashboard`. Vercel detects Next.js; leave the build settings as they are.
3. **Environment Variables** (from Supabase → **Project Settings → API**):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<PROJECT_REF>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the **anon / publishable** key. Never the service-role key. |

4. **Deploy.** Note the URL, e.g. `https://fitness-hub-yourname.vercel.app`.

The anon key ends up in the website's code, and that's fine: it's designed to be public. Every table's
policy checks `is_owner()`, so without your login it reads nothing and writes nothing.

## 2. Install it
- **iPhone / iPad:** open the URL in **Safari** → Share → **Add to Home Screen**. Open it from the home screen and
  sign in once. The installed app keeps its own login, separate from Safari.
- It follows your device's light/dark setting.

## 3. Privacy page (WHOOP asks for one)
WHOOP's app form wants a privacy policy link. The dashboard serves a short one at
`https://<your-vercel-url>/privacy.html` ([source](../dashboard/public/privacy.html)); use that link in the [WHOOP guide](whoop.md).

## Check it worked
1. Open the app and sign in. Today should say **Waiting for your first sync**. That's correct for now.
2. Log → Measurement: add any value, see it in History, then delete it (tap **Delete**, then **Sure?**).
3. In Supabase's SQL Editor, confirm the policies recognise you. The SQL Editor runs as an admin, so
   impersonate your user first: in the editor's role menu choose **authenticated** and your user (if your
   editor has that option), then run:
   ```sql
   select public.is_owner();   -- true
   ```
   If the option isn't there, step 2 working is proof enough: the insert would have been refused otherwise.

## Try it without data
On your computer, `cd dashboard && npm install && npm run demo`, then open http://localhost:3000. It uses sample
numbers and skips the login. Add `?state=loading`, `?state=empty` or `?state=error` to a page URL to see those states.

## Updating
Push to the branch Vercel deploys from and it rebuilds on its own. If an update changes the schema,
re-run `001_schema.sql` first ([Supabase guide](supabase.md#3-create-the-tables)).

**Next:** [WHOOP](whoop.md)
