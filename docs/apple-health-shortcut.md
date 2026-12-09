# 4. Apple Health Shortcut: calories, protein, weight, body fat

Apple Health is where your Apple Watch, MyFitnessPal and InBody already meet. There's no server API for it,
so an iPhone Shortcut reads the day totals and posts them to the `health-ingest` function every morning.

**Steps are not sent.** They come from WHOOP, and the server ignores `steps` from Apple Health.

## Before you start
- [WHOOP guide](whoop.md) done (it deploys `health-ingest` and sets `INGEST_SECRET`).
- **MyFitnessPal:** Settings → Sharing & Privacy → Apple Health → turn on writing nutrition.
- **InBody app:** turn on Apple Health sync.
- In the **Health app**, check which units you use (Browse → Body Measurements → Weight shows *kg* or *lb*).
  You'll type that unit into the Shortcut so the server can convert it.

## Check the endpoint first (2 minutes)
From your computer:
```bash
curl -sS -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/health-ingest" \
     -H "x-hub-secret: <INGEST_SECRET>" -H "content-type: application/json" \
     -d '{"day":"2000-01-01","metrics":{"shortcut_test":"1"}}'
```
Expect `{"ok":true,"saved":1,"skipped":[]}`. Then remove the test row in the SQL Editor:
`delete from daily_metrics where metric = 'shortcut_test';`
A `Forbidden` means the secret doesn't match; a 404 means the function isn't deployed.

## What the Shortcut sends

| Health type (in Shortcuts) | JSON key | Total | Source filter | On the dashboard |
|---|---|---|---|---|
| Dietary Energy | `dietary_energy` | Sum | MyFitnessPal | Trends, food streak on Today |
| Protein | `protein` | Sum | MyFitnessPal | Protein goal on Today, Trends |
| Active Energy | `active_energy` | Sum | **your Apple Watch** | Trends |
| Weight | `body_mass` | Average | none | Body on Today, Trends |
| Body Fat Percentage | `body_fat_percentage` | Average | none | Body, Trends |
| Lean Body Mass | `lean_body_mass` | Average | none | Body, Trends |
| Carbohydrates, Total Fat | `carbs`, `fat` | Sum | MyFitnessPal | stored, not charted yet |
| Exercise Minutes | `exercise_minutes` | Sum | your Apple Watch | stored, not charted yet |

The first six are the ones the dashboard uses; start with those.

**Why the source filters:** *Find Health Samples* returns samples from every app and device, and adding them
up double-counts (your iPhone and Watch both log energy; another app might log food too). The Health app
de-duplicates its own totals; Shortcuts doesn't. On days you don't wear the Watch, active energy stays empty
rather than showing the iPhone's partial number.

## Build it
Open **Shortcuts** → **+** → name it **Fitness Hub → Health**. Add these actions in order (search for each
action's name in the action list). Menu wording can differ slightly between iOS versions.

**The loop (sends the last 3 days, so a missed morning fixes itself):**

1. **Repeat** → *3* times. Everything below goes **inside** the Repeat.

**The day being sent:**

2. **Date** → *Current Date*.
3. **Adjust Date** → *Subtract* → tap the number and pick the **Repeat Index** variable → *days* → from *Date*.
4. **Adjust Date** → *Get Start of Day* of *Adjusted Date*. → **Set Variable** `DayStart`.
5. **Adjust Date** → *Add* *1 day* to `DayStart` → **Adjust Date** → *Subtract* *1 second* from that.
   → **Set Variable** `DayEnd`. (Now the day runs from 00:00:00 to 23:59:59.)
6. **Format Date** → `DayStart` → Date Format *Custom* → `yyyy-MM-dd` → **Set Variable** `Day`.

**One block per metric** (repeat for each row of the table above):

7. **Find Health Samples** where *All* of:
   - *Type* is **Dietary Energy**
   - *Start Date* **is between** `DayStart` and `DayEnd`
   - *Source* is **MyFitnessPal** (for food; your Apple Watch for active energy; leave out for body metrics)
8. **Calculate Statistics** → *Sum* (or *Average* for Weight, Body Fat Percentage, Lean Body Mass) of *Health Samples*.
9. **Set Variable** → `Calories` (then `Protein`, `ActiveEnergy`, `Weight`, `BodyFat`, `LeanMass`).

Tip: build the first block, long-press it to **Duplicate**, then change the type, filter, statistic and variable name.

**Send it:**

10. **Get Contents of URL** → `https://<PROJECT_REF>.supabase.co/functions/v1/health-ingest`
    - Method **POST**
    - Headers: `x-hub-secret` = your `INGEST_SECRET`
    - Request Body **JSON**, with fields:
      - `day` (Text) → the `Day` variable
      - `metrics` (Dictionary) → inside it, Text fields that combine the variable and its unit:

        | Key | Value (variable + space + unit) |
        |---|---|
        | `dietary_energy` | `Calories` kcal |
        | `protein` | `Protein` g |
        | `active_energy` | `ActiveEnergy` kcal |
        | `body_mass` | `Weight` kg *(or lb)* |
        | `body_fat_percentage` | `BodyFat` % |
        | `lean_body_mass` | `LeanMass` kg *(or lb)* |

Close the Repeat. That's the Shortcut.

The server converts lb→kg, kJ→kcal and the like. A day with no samples comes through as 0 or blank and is
skipped (no InBody scan that day ≠ weighing 0), so empty days stay empty on the charts. Body fat can arrive as
`0.185` or `18.5`; both are stored as 18.5 %.

## Run it once by hand
Tap ▶︎ in the Shortcut. iOS asks for permission to read each Health type the first time: allow all.
To see the server's answer while testing, add **Show Result** (*Contents of URL*) after step 10 and remove it
when you're happy. You want `"ok":true` and `"saved"` above 0; anything in `"skipped"` says what and why.

## Automate it
Health data is locked while the phone is locked, so the Shortcut runs when you **open an app** in the morning.
WHOOP is a good trigger: you open it after waking.

**Shortcuts → Automation → + → App** → choose **WHOOP** → **Is Opened** → **Run Immediately** → **Next** →
pick **Fitness Hub → Health**. Turn off *Notify When Run* if you don't want the banner.

It sends the last 3 days every time, and the server overwrites each day with the newer totals, so running it
several times a day is harmless, and dinner logged the next morning still lands on the right day.

## Check it worked
- In the SQL Editor: `select day, metric, value, unit from daily_metrics order by day desc, metric limit 20;`
- `select ran_at, ok, details from sync_runs where function = 'health-ingest' order by ran_at desc limit 3;`
- On the dashboard, Today's **Protein** shows yesterday's number and the **Health … ago** chip is green.

## Keep the secret safe
Your `INGEST_SECRET` is saved inside this Shortcut, so **don't share the Shortcut**. If it ever leaks,
[rotate the secret](maintenance.md#rotating-a-secret) and paste the new one into step 10.

**Next:** [Apple Health backfill](apple-health-backfill.md) (optional)
