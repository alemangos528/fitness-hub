---
name: fitness-ui-system
description: Use whenever auditing, designing, or refactoring frontend UI/UX for this fitness app to eliminate generic AI templates and enforce a Whoop + Strava + Duolingo-inspired product identity.
---

# Fitness Product Design System (Anti-AI-Slop)

## 1. Visual & Interaction DNA (What to Take From Each Reference)
- **Whoop (Biometric Precision & Dark Telemetry):**
  - High-contrast dark surfaces (`#0B0D10` canvas, `#13171D` elevated cards, `1px solid` hairlines—never blurry drop shadows).
  - Tabular, ultra-legible metrics (`font-variant-numeric: tabular-nums`), crisp data rings/gauges, and semantic status colors only for readiness/strain/recovery.
- **Strava (Activity Feed & Effort Proof):**
  - Clean activity cards anchored by a single hero visual (route/pace/volume sparkline or split chart) + 3 scannable hard stats—no walls of marketing copy.
  - Earned social/community proof (kudos, PR badges, split comparisons) instead of generic SaaS testimonials.
- **Duolingo (Tactile Habit Loops & Momentum):**
  - Chunky, tactile primary buttons with subtle bottom-border depth (`border-b-4`) and snappy press feedback (`active:translate-y-0.5`).
  - Clear daily streak counters, progress bars, and micro-celebration states that feel motivating without clutter.

## 2. Explicit Bans (AI Slop Tells to Eliminate)
- **Banned Colors & Surfaces:** Purple/indigo/violet gradients, generic blue-to-pink SaaS hero blobs, glassmorphism blurs on every card, and low-contrast gray-on-gray text.
- **Banned Layouts:** Centered hero + 3 identical icon-in-a-box feature cards, fake floating 3D shapes, oversized stock-looking mockups, and symmetrical Bento grids with filler stats.
- **Banned Copy & Fonts:** Default `Inter` everywhere without typographic contrast; buzzwords ("Unlock your potential", "AI-powered", "Seamless"); invented metrics or fake user quotes.

## 3. Code & State Discipline
- **Font Pairing:** Geometric/grotesk display headings + clean readable UI body + `tabular-nums` on every number, timer, heart rate, streak, or distance.
- **Required Interactive States:** Every interactive component must include explicit `hover`, `active` (tactile press), `focus-visible`, `loading` (skeleton), `empty` (actionable prompt to log first workout), and `error` states.
- **Motion:** Respect `prefers-reduced-motion` and keep transitions fast (`120ms–200ms`).
