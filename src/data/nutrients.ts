// US/Canada adult reference intakes
// ul: safe upper level, food included
export type Sex = "male" | "female";
export interface NutrientDef {
  key: string; label: string; unit: string;
  group: "macro" | "detail" | "vitamin" | "mineral";
  rda?: { male: number; female: number };
  ul?: number;
  // Stay under this
  limit?: number;
  usda?: string[];
}
const n = (key: string, label: string, unit: string, group: NutrientDef["group"], usda: string[], x: Partial<NutrientDef> = {}): NutrientDef =>
  ({ key, label, unit, group, usda, ...x });
const rda = (male: number, female = male) => ({ rda: { male, female } });

export const NUTRIENTS: NutrientDef[] = [
  n("calories", "Calories", "kcal", "macro", ["208", "957", "958"]),
  n("protein_g", "Protein", "g", "macro", ["203"]),
  n("carbs_g", "Carbohydrates", "g", "macro", ["205"]),
  n("fat_g", "Total fat", "g", "macro", ["204"]),
  n("fiber_g", "Fibre", "g", "detail", ["291"], rda(38, 25)),
  n("sugar_g", "Total sugar", "g", "detail", ["269", "269.3"]),
  n("added_sugar_g", "Added sugar", "g", "detail", ["539"], { limit: 50 }),
  n("sat_fat_g", "Saturated fat", "g", "detail", ["606"]),
  n("mono_fat_g", "Monounsaturated fat", "g", "detail", ["645"]),
  n("poly_fat_g", "Polyunsaturated fat", "g", "detail", ["646"]),
  n("sodium_mg", "Sodium", "mg", "mineral", ["307"], { limit: 2300 }),
  n("potassium_mg", "Potassium", "mg", "mineral", ["306"], rda(3400, 2600)),
  n("calcium_mg", "Calcium", "mg", "mineral", ["301"], { ...rda(1000), ul: 2500 }),
  n("iron_mg", "Iron", "mg", "mineral", ["303"], { ...rda(8, 18), ul: 45 }),
  n("magnesium_mg", "Magnesium", "mg", "mineral", ["304"], rda(410, 315)),
  n("zinc_mg", "Zinc", "mg", "mineral", ["309"], { ...rda(11, 8), ul: 40 }),
  n("vit_a_ug", "Vitamin A (RAE)", "µg", "vitamin", ["320"], rda(900, 700)),
  n("vit_c_mg", "Vitamin C", "mg", "vitamin", ["401"], { ...rda(90, 75), ul: 2000 }),
  n("vit_d_ug", "Vitamin D", "µg", "vitamin", ["328"], { ...rda(15), ul: 100 }),
  n("vit_e_mg", "Vitamin E", "mg", "vitamin", ["323"], rda(15)),
  n("vit_k_ug", "Vitamin K", "µg", "vitamin", ["430"], rda(120, 90)),
  n("b1_mg", "Thiamin (B1)", "mg", "vitamin", ["404"], rda(1.2, 1.1)),
  n("b2_mg", "Riboflavin (B2)", "mg", "vitamin", ["405"], rda(1.3, 1.1)),
  n("b3_mg", "Niacin (B3)", "mg", "vitamin", ["406"], rda(16, 14)),
  n("b6_mg", "Vitamin B6", "mg", "vitamin", ["415"], rda(1.3)),
  n("folate_ug", "Folate", "µg", "vitamin", ["417", "435"], rda(400)),
  n("b12_ug", "Vitamin B12", "µg", "vitamin", ["418"], rda(2.4)),
  // Labels and USDA only
  n("b5_mg", "Pantothenic acid (B5)", "mg", "vitamin", ["410"], rda(5)),
  n("biotin_ug", "Biotin (B7)", "µg", "vitamin", ["416"], rda(30)),
  n("phosphorus_mg", "Phosphorus", "mg", "mineral", ["305"], { ...rda(700), ul: 4000 }),
  n("selenium_ug", "Selenium", "µg", "mineral", ["317"], { ...rda(55), ul: 400 }),
  n("copper_mg", "Copper", "mg", "mineral", ["312"], { ...rda(0.9), ul: 10 }),
  n("manganese_mg", "Manganese", "mg", "mineral", ["315"], { ...rda(2.3, 1.8), ul: 11 }),
  n("iodine_ug", "Iodine", "µg", "mineral", ["314"], { ...rda(150), ul: 1100 }),
  n("cholesterol_mg", "Cholesterol", "mg", "detail", ["601"]),
];
export const NUTRIENT = new Map(NUTRIENTS.map((d) => [d.key, d]));
export const NUTRIENT_KEYS = NUTRIENTS.map((d) => d.key);

export function referenceIntake(key: string, sex: Sex | undefined, age: number | undefined): number | undefined {
  const d = NUTRIENT.get(key);
  if (!d?.rda) return undefined;
  const a = age ?? 30;
  // Sex unknown: use higher value
  let v = sex ? d.rda[sex] : Math.max(d.rda.male, d.rda.female);
  if (key === "iron_mg" && sex === "female" && a > 50) v = 8;
  if (key === "calcium_mg" && ((sex === "female" && a > 50) || a > 70)) v = 1200;
  if (key === "vit_d_ug" && a > 70) v = 20;
  if (key === "b6_mg" && a > 50) v = sex === "female" ? 1.5 : 1.7;
  if (key === "magnesium_mg" && a <= 30 && sex) v = sex === "female" ? 310 : 400;
  if (key === "fiber_g" && a > 50) v = sex === "female" ? 21 : 30;
  return v;
}
