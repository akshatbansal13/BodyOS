// name | aliases | primary | secondary | equipment | pattern | category | u/b (one- or two-sided)
const RAW = `
Barbell bench press|bench press,flat bench,bench|chest|front_delts,triceps,upper_chest|barbell|horizontal push|compound|b
Dumbbell bench press|db bench|chest|front_delts,triceps,upper_chest|dumbbell|horizontal push|compound|b
Incline barbell press|incline bench press,incline bench|upper_chest|chest,front_delts,triceps|barbell|incline push|compound|b
Incline dumbbell press|incline db press|upper_chest|chest,front_delts,triceps|dumbbell|incline push|compound|b
Decline bench press|decline bench|chest|triceps|barbell|horizontal push|compound|b
Machine chest press|chest press|chest|front_delts,triceps|machine|horizontal push|compound|b
Push-up|pushup,push ups,pushups|chest|front_delts,triceps,abs|bodyweight|horizontal push|compound|b
Dip|dips,chest dip|chest,triceps|front_delts|bodyweight|vertical push|compound|b
Cable fly|cable crossover,chest fly|chest|front_delts|cable|fly|isolation|b
Dumbbell fly|db fly|chest|front_delts|dumbbell|fly|isolation|b
Pec deck|machine fly|chest|front_delts|machine|fly|isolation|b
Low-to-high cable fly|low cable fly|upper_chest|front_delts|cable|fly|isolation|b
Overhead press|ohp,military press,shoulder press,barbell shoulder press|front_delts|side_delts,triceps,upper_chest,traps|barbell|vertical push|compound|b
Dumbbell shoulder press|db shoulder press|front_delts|side_delts,triceps|dumbbell|vertical push|compound|b
Arnold press||front_delts,side_delts|triceps|dumbbell|vertical push|compound|b
Machine shoulder press||front_delts|side_delts,triceps|machine|vertical push|compound|b
Lateral raise|side raise,lateral raises,dumbbell lateral raise|side_delts|traps|dumbbell|raise|isolation|b
Cable lateral raise|single arm cable lateral raise|side_delts||cable|raise|isolation|u
Front raise||front_delts||dumbbell|raise|isolation|b
Rear delt fly|reverse fly,bent over lateral raise,reverse pec deck|rear_delts|upper_back|dumbbell|raise|isolation|b
Face pull|face pulls|rear_delts|upper_back,traps|cable|horizontal pull|isolation|b
Upright row||side_delts,traps|biceps|barbell|vertical pull|compound|b
Barbell shrug|shrug,shrugs|traps|forearms|barbell|shrug|isolation|b
Dumbbell shrug||traps|forearms|dumbbell|shrug|isolation|b
Pull-up|pullup,pull ups,pullups|lats|biceps,upper_back,forearms|bodyweight|vertical pull|compound|b
Chin-up|chinup,chin ups|lats,biceps|upper_back,forearms|bodyweight|vertical pull|compound|b
Lat pulldown|pulldown,lat pull down|lats|biceps,upper_back|cable|vertical pull|compound|b
Straight-arm pulldown||lats|triceps|cable|vertical pull|isolation|b
Barbell row|bent over row,bent-over row|upper_back,lats|biceps,rear_delts,lower_back|barbell|horizontal pull|compound|b
Dumbbell row|single arm row,one arm dumbbell row|lats,upper_back|biceps,rear_delts|dumbbell|horizontal pull|compound|u
Seated cable row|cable row,seated row|upper_back,lats|biceps,rear_delts|cable|horizontal pull|compound|b
T-bar row||upper_back,lats|biceps,rear_delts,lower_back|barbell|horizontal pull|compound|b
Chest-supported row|machine row|upper_back|lats,biceps,rear_delts|machine|horizontal pull|compound|b
Inverted row|bodyweight row|upper_back|lats,biceps,rear_delts|bodyweight|horizontal pull|compound|b
Barbell curl|bicep curl,biceps curl|biceps|forearms|barbell|elbow flexion|isolation|b
Dumbbell curl|db curl|biceps|forearms|dumbbell|elbow flexion|isolation|b
Hammer curl|hammer curls|biceps,forearms||dumbbell|elbow flexion|isolation|b
Preacher curl||biceps|forearms|machine|elbow flexion|isolation|b
Incline dumbbell curl||biceps|forearms|dumbbell|elbow flexion|isolation|b
Cable curl||biceps|forearms|cable|elbow flexion|isolation|b
Concentration curl||biceps|forearms|dumbbell|elbow flexion|isolation|u
Triceps pushdown|tricep pushdown,pushdown,rope pushdown|triceps||cable|elbow extension|isolation|b
Overhead triceps extension|tricep extension,overhead extension|triceps||dumbbell|elbow extension|isolation|b
Skull crusher|skullcrusher,lying triceps extension|triceps||barbell|elbow extension|isolation|b
Close-grip bench press|close grip bench|triceps|chest,front_delts|barbell|horizontal push|compound|b
Wrist curl||forearms||dumbbell|wrist|isolation|b
Farmer's carry|farmers walk,farmer carry|forearms,traps|abs,obliques|dumbbell|carry|compound|b
Back squat|squat,barbell squat,squats|quads|glutes,adductors,lower_back|barbell|squat|compound|b
Front squat||quads|glutes,abs,upper_back|barbell|squat|compound|b
Goblet squat||quads|glutes,adductors,abs|dumbbell|squat|compound|b
Bodyweight squat|air squat|quads|glutes,adductors|bodyweight|squat|compound|b
Hack squat||quads|glutes|machine|squat|compound|b
Leg press||quads|glutes,adductors|machine|squat|compound|b
Leg extension|leg extensions|quads||machine|knee extension|isolation|b
Bulgarian split squat|split squat|quads,glutes|adductors,abductors|dumbbell|lunge|compound|u
Lunge|lunges,walking lunge|quads,glutes|adductors,hamstrings,abductors|dumbbell|lunge|compound|u
Step-up|step ups|quads,glutes|abductors|dumbbell|lunge|compound|u
Deadlift|conventional deadlift|hamstrings,glutes,lower_back|traps,quads,upper_back,forearms,lats|barbell|hinge|compound|b
Sumo deadlift||glutes,adductors|hamstrings,quads,traps,lower_back,forearms|barbell|hinge|compound|b
Romanian deadlift|rdl,stiff leg deadlift|hamstrings|glutes,lower_back,forearms|barbell|hinge|compound|b
Dumbbell Romanian deadlift|db rdl|hamstrings|glutes,lower_back,forearms|dumbbell|hinge|compound|b
Single-leg Romanian deadlift|single leg rdl|hamstrings,glutes|abductors,lower_back|dumbbell|hinge|compound|u
Good morning||hamstrings,lower_back|glutes|barbell|hinge|compound|b
Lying leg curl|leg curl,hamstring curl|hamstrings|calves|machine|knee flexion|isolation|b
Seated leg curl||hamstrings||machine|knee flexion|isolation|b
Nordic curl||hamstrings||bodyweight|knee flexion|isolation|b
Hip thrust|barbell hip thrust|glutes|hamstrings|barbell|hip extension|compound|b
Glute bridge||glutes|hamstrings|bodyweight|hip extension|compound|b
Cable kickback|glute kickback|glutes||cable|hip extension|isolation|u
Kettlebell swing||glutes,hamstrings|lower_back,abs|kettlebell|hinge|compound|b
Hip abduction machine|hip abduction|abductors|glutes|machine|abduction|isolation|b
Side-lying leg raise|banded lateral walk|abductors|glutes|bodyweight|abduction|isolation|u
Hip adduction machine|hip adduction|adductors||machine|adduction|isolation|b
Copenhagen plank||adductors|obliques|bodyweight|adduction|isolation|u
Standing calf raise|calf raise,calf raises|calves||machine|ankle|isolation|b
Seated calf raise||calves||machine|ankle|isolation|b
Single-leg calf raise||calves||bodyweight|ankle|isolation|u
Plank|front plank|abs|obliques|bodyweight|anti-extension|isolation|b
Side plank||obliques|abductors|bodyweight|anti-lateral|isolation|u
Crunch|crunches,sit up,sit-up|abs||bodyweight|trunk flexion|isolation|b
Cable crunch||abs||cable|trunk flexion|isolation|b
Hanging leg raise|leg raise,leg raises|abs|obliques,forearms|bodyweight|trunk flexion|isolation|b
Ab wheel rollout|ab wheel|abs|lats,obliques|bodyweight|anti-extension|isolation|b
Russian twist||obliques|abs|bodyweight|rotation|isolation|b
Pallof press||obliques|abs|cable|anti-rotation|isolation|u
Back extension|hyperextension|lower_back|glutes,hamstrings|bodyweight|hinge|isolation|b
Running|run,jog,jogging,treadmill||quads,hamstrings,calves|bodyweight|cardio|cardio|b
Cycling|bike,stationary bike||quads,calves|machine|cardio|cardio|b
Rowing machine|rower,rowing||upper_back,lats,quads|machine|cardio|cardio|b
Swimming|swim||lats,front_delts|bodyweight|cardio|cardio|b
Walking|walk|||bodyweight|cardio|cardio|b
Jump rope|skipping||calves|bodyweight|cardio|cardio|b
`;
const list = (s: string) => s.split(",").filter(Boolean);
export interface SeedExercise { name: string; aliases: string[]; primary: string[]; secondary: string[]; equipment: string; pattern: string; category: string; unilateral: boolean }
export const SEED_EXERCISES: SeedExercise[] = RAW.trim().split("\n").map((l) => {
  const [name, aliases, p, s, equipment, pattern, category, u] = l.split("|");
  return { name, aliases: list(aliases), primary: list(p), secondary: list(s), equipment, pattern, category, unilateral: u === "u" };
});
