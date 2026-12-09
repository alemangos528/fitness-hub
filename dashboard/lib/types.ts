export type SummaryRow = {
  day: string;
  recovery_score: number | null;
  hrv_ms: number | null;
  resting_hr: number | null;
  strain: number | null;
  steps: number | null;
  sleep_performance: number | null;
  hours_in_bed: number | null;
  cycle_id: number;
};

export type DailyMetric = {
  day: string;
  metric: string;
  value: number;
  unit: string | null;
};

export type Measurement = {
  id: number;
  measured_at: string;
  metric: string;
  value: number;
  unit: string | null;
  note: string | null;
};

export type NewMeasurement = Omit<Measurement, "id">;

export type Workout = {
  id: string;
  source: string;
  sport: string | null;
  start_at: string;
  end_at: string | null;
  distance_m: number | null;
  avg_hr: number | null;
  kcal: number | null;
  strain: number | null;
  notes: string | null;
  /** Milliseconds in heart-rate zones 0–5 (WHOOP workouts only). */
  zones: number[] | null;
};

export type NewWorkout = Omit<Workout, "id" | "source" | "zones" | "strain">;

export type Goals = { steps: number; protein: number };

export type SyncRun = {
  ran_at: string;
  function: string;
  ok: boolean;
  details: Record<string, unknown> | null;
};

/** One point on a chart. null = no data that day (the line breaks). */
export type Point = { day: string; value: number | null };
