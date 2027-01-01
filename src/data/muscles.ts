export interface MuscleDef { id: string; label: string; region: string; weekly: [number, number]; measure?: string }
// weekly: general set range
const m = (id: string, label: string, region: string, lo: number, hi: number, measure?: string): MuscleDef => ({ id, label, region, weekly: [lo, hi], measure });
export const MUSCLES: MuscleDef[] = [
  m("chest", "Chest", "Push", 8, 20, "chest"),
  m("upper_chest", "Upper chest", "Push", 4, 12, "chest"),
  m("front_delts", "Front delts", "Push", 4, 14, "shoulders"),
  m("side_delts", "Side delts", "Push", 6, 20, "shoulders"),
  m("rear_delts", "Rear delts", "Pull", 6, 20, "shoulders"),
  m("triceps", "Triceps", "Push", 6, 18, "arm"),
  m("biceps", "Biceps", "Pull", 6, 18, "arm"),
  m("forearms", "Forearms", "Pull", 3, 14, "forearm"),
  m("traps", "Traps", "Pull", 4, 16, "neck"),
  m("upper_back", "Upper back", "Pull", 8, 20, "chest"),
  m("lats", "Lats", "Pull", 8, 20, "chest"),
  m("lower_back", "Lower back", "Core", 3, 12, "waist"),
  m("abs", "Abs", "Core", 4, 18, "waist"),
  m("obliques", "Obliques", "Core", 3, 14, "waist"),
  m("glutes", "Glutes", "Legs", 6, 18, "hips"),
  m("abductors", "Hip abductors", "Legs", 2, 12, "hips"),
  m("adductors", "Adductors", "Legs", 2, 12, "thigh"),
  m("quads", "Quadriceps", "Legs", 8, 18, "thigh"),
  m("hamstrings", "Hamstrings", "Legs", 6, 16, "thigh"),
  m("calves", "Calves", "Legs", 6, 16, "calf"),
];
export const MUSCLE = new Map(MUSCLES.map((d) => [d.id, d]));
export const MUSCLE_IDS = MUSCLES.map((d) => d.id) as [string, ...string[]];
