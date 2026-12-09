// What each number means, how to show it, and which direction is "better".
export type Better = "up" | "down" | "neither";

export type MetricDef = {
  label: string;
  unit: string;          // shown after the value
  decimals: number;
  better: Better;
};

export const METRICS: Record<string, MetricDef> = {
  recovery_score:    { label: "Recovery",          unit: "%",    decimals: 0, better: "up" },
  hrv_ms:            { label: "HRV",               unit: "ms",   decimals: 0, better: "up" },
  resting_hr:        { label: "Resting heart rate", unit: "bpm", decimals: 0, better: "down" },
  sleep_performance: { label: "Sleep performance", unit: "%",    decimals: 0, better: "up" },
  hours_in_bed:      { label: "Time in bed",       unit: "h",    decimals: 1, better: "neither" },
  strain:            { label: "Strain",            unit: "",     decimals: 1, better: "neither" },
  steps:             { label: "Steps",             unit: "",     decimals: 0, better: "up" },
  dietary_energy:    { label: "Calories eaten",    unit: "kcal", decimals: 0, better: "neither" },
  protein:           { label: "Protein",           unit: "g",    decimals: 0, better: "neither" },
  carbs:             { label: "Carbs",             unit: "g",    decimals: 0, better: "neither" },
  fat:               { label: "Fat",               unit: "g",    decimals: 0, better: "neither" },
  active_energy:     { label: "Active calories",   unit: "kcal", decimals: 0, better: "neither" },
  body_mass:         { label: "Weight",            unit: "kg",   decimals: 1, better: "neither" },
  body_fat_percentage: { label: "Body fat",        unit: "%",    decimals: 1, better: "down" },
  lean_body_mass:    { label: "Lean mass",         unit: "kg",   decimals: 1, better: "up" },
};

/** Things you measure by hand on the Log page. `time` metrics are entered as m:ss and stored in seconds. */
export type ManualMetric = { key: string; label: string; unit: string; kind?: "time"; better: Better };

export const MANUAL_METRICS: ManualMetric[] = [
  { key: "waist",              label: "Waist",                   unit: "cm", better: "down" },
  { key: "vertical_no_arms",   label: "Vertical jump (no arms)", unit: "cm", better: "up" },
  { key: "vertical_with_arms", label: "Vertical jump (arm swing)", unit: "cm", better: "up" },
  { key: "1k_time",            label: "1 km time",               unit: "s",  kind: "time", better: "down" },
  { key: "5k_time",            label: "5 km time",               unit: "s",  kind: "time", better: "down" },
  { key: "inbody_smm",         label: "Skeletal muscle mass (InBody)", unit: "kg", better: "up" },
];

export function manualMetric(key: string): ManualMetric {
  return MANUAL_METRICS.find((m) => m.key === key)
    ?? { key, label: key.replace(/_/g, " "), unit: "", better: "neither" };
}

/** WHOOP's recovery zones. Always shown with a label, never colour alone. */
export function recoveryZone(score: number): { status: "good" | "warning" | "critical"; label: string } {
  if (score >= 67) return { status: "good", label: "Green" };
  if (score >= 34) return { status: "warning", label: "Yellow" };
  return { status: "critical", label: "Red" };
}
