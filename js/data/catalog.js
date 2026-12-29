
  const PALETTE = [
    { id: "sky", hex: "#38bdf8", name: "Sky" },
    { id: "indigo", hex: "#818cf8", name: "Indigo" },
    { id: "emerald", hex: "#34d399", name: "Emerald" },
    { id: "amber", hex: "#fbbf24", name: "Amber" },
    { id: "rose", hex: "#fb7185", name: "Rose" },
    { id: "violet", hex: "#a78bfa", name: "Violet" },
    { id: "slate", hex: "#94a3b8", name: "Slate" },
  ];

  const ACCENT_PRESETS = [
    { id: "sky", name: "Sky", hex: "#38bdf8", text: "#041520", lightHex: "#0284c7", lightText: "#ffffff" },
    { id: "indigo", name: "Indigo", hex: "#818cf8", text: "#ffffff", lightHex: "#4f46e5", lightText: "#ffffff" },
    { id: "emerald", name: "Emerald", hex: "#34d399", text: "#022c22", lightHex: "#059669", lightText: "#ffffff" },
    { id: "amber", name: "Amber", hex: "#fbbf24", text: "#1c1300", lightHex: "#d97706", lightText: "#ffffff" },
    { id: "rose", name: "Rose", hex: "#fb7185", text: "#2a060e", lightHex: "#e11d48", lightText: "#ffffff" },
    { id: "violet", name: "Violet", hex: "#a78bfa", text: "#1a0d36", lightHex: "#7c3aed", lightText: "#ffffff" },
  ];

  const BG_PRESETS = [
    {
      id: "oled",
      name: "OLED",
      dark: { bg: "#000000", elev: "#0a0a0a", card: "#121212", hover: "#1d1d1d", border: "#232323", borderStrong: "#333333" },
      light: { bg: "#fafafa", elev: "#ffffff", card: "#f4f4f5", hover: "#e4e4e7", border: "#e4e4e7", borderStrong: "#d4d4d8" },
    },
  ];

  const BASE_EXERCISE_REPO = [
    {
      group: "Chest",
      secondary: ["Front Delts", "Triceps"],
      items: [
        { name: "Bench Press", cue: "Retract shoulder blades, lower bar to mid-chest, drive up smoothly." },
        { name: "Incline Barbell Press", cue: "Set bench 30°, lower to upper chest to bias clavicular pecs." },
        { name: "Incline Dumbbell Press", cue: "Press dumbbells up and slightly inward with controlled descent." },
        { name: "Decline Bench Press", cue: "Lower bar to lower sternum with elbows tucked ~45°." },
        { name: "Dumbbell Flyes", cue: "Maintain a soft elbow bend and open wide for a deep chest stretch." },
        { name: "Cable Crossover", cue: "Step forward and squeeze palms together across your midline." },
        { name: "Pec Deck Machine", cue: "Keep shoulders down and bring forearms together smoothly." },
        { name: "Chest Dips", cue: "Lean torso forward slightly and lower until upper arms parallel floor." },
        { name: "Push-ups", cue: "Keep core braced in a straight line and chest nearly touching floor." },
        { name: "Landmine Press", cue: "Drive barbell upward at an arc while squeezing upper chest." },
      ],
    },
    {
      group: "Lats",
      secondary: ["Upper Back", "Biceps"],
      items: [
        { name: "Lat Pulldown", cue: "Keep chest tall and pull elbows down toward your hips." },
        { name: "Pull-ups", cue: "Start from a dead hang and drive chin smoothly over the bar." },
        { name: "Straight-Arm Pulldown", cue: "Sweep straight arms down to thighs keeping lats engaged." },
        { name: "Single-Arm Dumbbell Row", cue: "Brace bench, pull dumbbell back in an arc toward hip." },
        { name: "Weighted Pull-ups", cue: "Attach dip belt plate and pull chest cleanly to bar with full dead hang." },
        { name: "Neutral-Grip Pulldown", cue: "Use parallel handle to bias lower lats and reduce shoulder stress." },
        { name: "Iliac Cable Row", cue: "Single-arm cable row pulling straight down toward hip in line with lats." },
        { name: "Meadows Row", cue: "Staggered stance landmine row pulling elbow wide for upper lats." },
        { name: "Yates Row", cue: "Underhand grip, slightly more upright torso to overload lower lats." },
      ],
    },
    {
      group: "Upper Back",
      secondary: ["Lats", "Rear Delts", "Biceps"],
      items: [
        { name: "Barbell Row", cue: "Hinge torso ~45°, pull bar to lower ribcage squeezing upper back." },
        { name: "Seated Cable Row", cue: "Keep spine neutral and pull handle cleanly to your stomach." },
        { name: "T-Bar Row", cue: "Pull chest-high with tight core and squeeze shoulder blades." },
        { name: "Chest-Supported Row", cue: "Keep torso pinned to pad and row strictly with back muscles." },
        { name: "Pendlay Row", cue: "Reset barbell dead on the floor every rep with explosive upper-back pull." },
        { name: "Seal Row", cue: "Lie face-down on elevated bench and row strictly with zero momentum." },
        { name: "Helms Row", cue: "Hinge chest onto incline bench and row dumbbells with strict pause." },
      ],
    },
    {
      group: "Lower Back",
      secondary: ["Hamstrings", "Glutes", "Upper Back"],
      items: [
        { name: "Deadlift", cue: "Brace lats and core, push floor away keeping bar close to shins." },
        { name: "Back Extension", cue: "Hinge smoothly at hips and extend spine to neutral without hyperextending." },
        { name: "Good Mornings", cue: "Hinge at hips with a flat back until torso nears parallel." },
        { name: "Seated Good Morning", cue: "Hinge torso forward seated to remove lower-body momentum." },
      ],
    },
    {
      group: "Traps",
      secondary: ["Upper Back", "Forearms"],
      items: [
        { name: "Barbell Shrugs", cue: "Elevate shoulders straight up toward ears and pause at top." },
        { name: "Kelso Shrug", cue: "Retract shoulder blades hard on incline bench without bending elbows." },
        { name: "Rack Pull", cue: "Partial deadlift from knee height to overload upper back and traps." },
      ],
    },
    {
      group: "Front Delts",
      secondary: ["Side Delts", "Triceps"],
      items: [
        { name: "Overhead Press", cue: "Squeeze glutes and press bar vertically overhead past head." },
        { name: "Dumbbell Shoulder Press", cue: "Press dumbbells upward without arching your lower back." },
        { name: "Arnold Press", cue: "Rotate palms from facing you to forward as you press overhead." },
        { name: "Front Raises", cue: "Lift weights to eye level with controlled slow lowering." },
        { name: "Behind-the-Neck Press", cue: "Light-to-moderate load only if mobility allows; controlled descent." },
      ],
    },
    {
      group: "Side Delts",
      secondary: ["Traps", "Front Delts"],
      items: [
        { name: "Lateral Raises", cue: "Lead with elbows slightly forward up to shoulder height." },
        { name: "Cable Lateral Raise", cue: "Sweep cable out to the side keeping smooth constant tension." },
        { name: "Upright Row", cue: "Pull bar smoothly to lower chest leading with your elbows." },
        { name: "Lu Raise", cue: "Raise light plates from hips all the way overhead in a smooth arc." },
        { name: "Egyptian Lateral Raise", cue: "Hold cable post and lean away for maximum tension in stretched range." },
        { name: "Landmine Lateral Raise", cue: "Press bar out to the side in an arc for smooth ascending tension." },
        { name: "Machine Lateral Raise", cue: "Keep shoulders depressed and drive forearms out to shoulder level." },
      ],
    },
    {
      group: "Rear Delts",
      secondary: ["Upper Back", "Traps"],
      items: [
        { name: "Face Pulls", cue: "Pull rope to forehead level while rotating thumbs back." },
        { name: "Rear Delt Flyes", cue: "Hinge forward and open arms wide squeezing rear delts." },
        { name: "Reverse Pec Deck", cue: "Push handles back in an arc keeping traps relaxed." },
        { name: "Powell Raise", cue: "Side-lying dumbbell raise to strictly isolate rear delt and rotator cuff." },
        { name: "Cable Y-Raise", cue: "Sweep cables upward into a Y shape to target lower traps and rear delts." },
        { name: "Seated Dumbbell Rear Delt Row", cue: "Hinge forward and row elbows wide to bias posterior deltoids." },
      ],
    },
    {
      group: "Biceps",
      secondary: ["Forearms"],
      items: [
        { name: "Barbell Curl", cue: "Pin elbows at your sides and curl with zero body swing." },
        { name: "EZ-Bar Curl", cue: "Grip angled bar comfortably and squeeze firmly at peak." },
        { name: "Dumbbell Curl", cue: "Supinate wrists as you curl to fully contract the biceps." },
        { name: "Incline Dumbbell Curl", cue: "Let arms hang behind torso for a deep long-head stretch." },
        { name: "Hammer Curl", cue: "Keep neutral thumbs-up grip to target brachialis and forearms." },
        { name: "Preacher Curl", cue: "Keep upper arms anchored on pad and lower under control." },
        { name: "Cable Curl", cue: "Curl handle steadily with continuous cable tension." },
        { name: "Concentration Curl", cue: "Brace elbow against inner thigh for strict peak isolation." },
        { name: "Spider Curl", cue: "Curl straight down from an incline bench for peak squeeze." },
      ],
    },
    {
      group: "Triceps",
      secondary: ["Chest", "Front Delts"],
      items: [
        { name: "Tricep Pushdown", cue: "Keep elbows tucked and extend forearms completely down." },
        { name: "Rope Pushdown", cue: "Split rope ends outward at the bottom for a strong lockout." },
        { name: "Overhead Tricep Extension", cue: "Extend cable or bar overhead to stretch the long head." },
        { name: "Dumbbell Overhead Extension", cue: "Lower weight behind head keeping elbows pointed forward." },
        { name: "Skull Crushers", cue: "Lower EZ-bar cleanly toward forehead and extend smoothly." },
        { name: "Close-Grip Bench Press", cue: "Hands shoulder-width apart, tuck elbows close to torso." },
        { name: "Tricep Dips", cue: "Keep torso upright to bias triceps through full lockout." },
        { name: "Diamond Push-ups", cue: "Hands form a diamond under chest; lower and press firmly." },
        { name: "Cable Tricep Kickback", cue: "Keep upper arm parallel to floor and extend back cleanly." },
        { name: "Bench Dips", cue: "Lower hips close to bench edge and drive palms down." },
      ],
    },
    {
      group: "Forearms",
      secondary: ["Biceps"],
      items: [
        { name: "Reverse Curl", cue: "Overhand grip to train brachioradialis and forearm extensors." },
        { name: "Wrist Curl", cue: "Rest forearms on bench palms up; curl bar using wrists only." },
        { name: "Reverse Wrist Curl", cue: "Palms down over bench edge; extend knuckles slowly upward." },
        { name: "Farmer's Walk", cue: "Carry heavy dumbbells at sides with tall posture and tight grip." },
        { name: "Dead Hang", cue: "Hang calmly from pull-up bar keeping shoulders packed." },
        { name: "Plate Pinch", cue: "Pinch weight plates firmly between thumb and fingers for time." },
        { name: "Behind-the-Back Wrist Curl", cue: "Hold bar behind glutes and curl wrists smoothly upward." },
        { name: "Wrist Roller", cue: "Roll weight steadily up and down with forearms parallel to floor." },
        { name: "Zottman Curl", cue: "Curl palms up, rotate to overhand at top, lower slowly." },
        { name: "Suitcase Carry", cue: "Carry one heavy dumbbell at your side keeping torso vertical." },
      ],
    },
    {
      group: "Quads",
      secondary: ["Glutes", "Hamstrings"],
      items: [
        { name: "Back Squat", cue: "Brace core, break at knees and hips, drive through mid-foot." },
        { name: "Front Squat", cue: "Keep elbows high and torso upright throughout the squat." },
        { name: "Goblet Squat", cue: "Hold weight at chest and sit deep between your hips." },
        { name: "Hack Squat", cue: "Lower deep with heels planted firmly on the platform." },
        { name: "Leg Press", cue: "Control depth without letting lower back lift off the pad." },
        { name: "Bulgarian Split Squat", cue: "Keep front knee tracking toes and lower back knee gently." },
        { name: "Leg Extension", cue: "Pause and squeeze quads hard at the top of every rep." },
        { name: "Walking Lunges", cue: "Take balanced strides and drive upward through front heel." },
        { name: "Step-ups", cue: "Drive through the working leg without pushing off the floor." },
        { name: "Sissy Squat", cue: "Push knees forward with hips extended for quad stretch." },
      ],
    },
    {
      group: "Hamstrings",
      secondary: ["Glutes", "Lower Back"],
      items: [
        { name: "Romanian Deadlift", cue: "Push hips straight back keeping slight bend in the knees." },
        { name: "Stiff-Leg Deadlift", cue: "Lower bar close along legs until hamstrings are fully stretched." },
        { name: "Lying Leg Curl", cue: "Keep hips pressed into pad while curling heels to glutes." },
        { name: "Seated Leg Curl", cue: "Lock lap pad firmly and squeeze heels smoothly downward." },
        { name: "Single-Leg Curl", cue: "Curl one leg at a time to balance left-right strength." },
        { name: "Nordic Curl", cue: "Lower torso slowly under control resisting with hamstrings." },
        { name: "Glute-Ham Raise", cue: "Keep hips extended and pull body up using hamstrings." },
        { name: "Kettlebell Swing", cue: "Snap hips powerfully forward while arms stay relaxed." },
        { name: "Cable Pull-Through", cue: "Hinge hips back cleanly and squeeze glutes at lockout." },
      ],
    },
    {
      group: "Glutes",
      secondary: ["Hamstrings", "Quads"],
      items: [
        { name: "Hip Thrust", cue: "Drive through heels and pause with full glute squeeze at top." },
        { name: "Barbell Glute Bridge", cue: "Keep upper back flat on floor and lift hips cleanly." },
        { name: "Single-Leg Hip Thrust", cue: "Keep pelvis level while driving through planted foot." },
        { name: "Cable Glute Kickback", cue: "Extend leg straight back squeezing glute without arching." },
        { name: "Sumo Squat", cue: "Wide stance, toes out; push knees outward as you rise." },
        { name: "Sumo Deadlift", cue: "Grip inside knees and wedge hips close to the bar." },
        { name: "Curtsy Lunges", cue: "Step back diagonally across body keeping front hip stable." },
        { name: "Frog Pumps", cue: "Soles together, knees out; pulse hips upward squeezing glutes." },
        { name: "Reverse Lunges", cue: "Step backward cleanly and drive up through front glute." },
      ],
    },
    {
      group: "Abductors",
      secondary: ["Glutes"],
      items: [
        { name: "Abduction Machine", cue: "Lean slightly forward and push knees smoothly outward." },
        { name: "Cable Hip Abduction", cue: "Sweep ankle strap straight out to side isolating gluteus medius." },
      ],
    },
    {
      group: "Adductors",
      secondary: ["Quads", "Glutes"],
      items: [
        { name: "Hip Adduction Machine", cue: "Control eccentric stretch and squeeze thighs smoothly together." },
        { name: "Cossack Squat", cue: "Deep lateral lunge building adductor strength and mobility." },
      ],
    },
    {
      group: "Calves",
      secondary: [],
      items: [
        { name: "Standing Calf Raise", cue: "Drop heels for a deep stretch, then rise high on toes." },
        { name: "Seated Calf Raise", cue: "Bent-knee position isolates the soleus; pause at bottom." },
        { name: "Donkey Calf Raise", cue: "Hinge at hips for maximum gastrocnemius stretch." },
        { name: "Leg Press Calf Raise", cue: "Balls of feet on lower edge; press through big toe." },
        { name: "Single-Leg Calf Raise", cue: "Full slow range of motion one leg at a time." },
        { name: "Smith Machine Calf Raise", cue: "Use a raised step for full stretch and top lockout." },
        { name: "Jump Rope Hops", cue: "Stay light on balls of feet with rhythmic ankle bounce." },
        { name: "Farmer's Carry on Toes", cue: "Walk slowly with heels elevated keeping ankles stable." },
        { name: "Paused Calf Raise", cue: "Hold 2 seconds at the bottom stretch before pressing up." },
      ],
    },
    {
      group: "Tibialis",
      secondary: ["Calves"],
      items: [
        { name: "Tibialis Raise", cue: "Lean back against wall and pull toes sharply up toward shins." },
        { name: "Heel Walks", cue: "Walk steadily on heels keeping toes lifted high off the floor." },
      ],
    },
    {
      group: "Core",
      secondary: ["Obliques"],
      items: [
        { name: "Hanging Leg Raise", cue: "Curl pelvis upward smoothly instead of swinging legs." },
        { name: "Captain's Chair Raise", cue: "Brace arms and lift knees cleanly toward your chest." },
        { name: "Cable Crunch", cue: "Round spine downward bringing ribs toward your hips." },
        { name: "Ab Wheel Rollout", cue: "Roll out while keeping lower back neutral and glutes tight." },
        { name: "Plank", cue: "Maintain a rigid line from head to heels squeezing core." },
        { name: "Dead Bug", cue: "Press lower back flat into floor extending opposite limbs." },
      ],
    },
    {
      group: "Obliques",
      secondary: ["Core"],
      items: [
        { name: "Side Plank", cue: "Lift hips high to keep obliques engaged symmetrically." },
        { name: "Russian Twist", cue: "Rotate ribcage cleanly side to side with braced core." },
        { name: "Bicycle Crunch", cue: "Bring opposite shoulder smoothly toward raised knee." },
        { name: "Pallof Press", cue: "Press handle straight out resisting rotational pull." },
        { name: "Hanging Windshield Wiper", cue: "Hang from bar with legs raised and sweep left to right." },
        { name: "Copenhagen Plank", cue: "Side plank with top leg on bench to hammer obliques and adductors." },
      ],
    },
    {
      group: "Neck",
      secondary: [],
      items: [
        { name: "Neck Curls", cue: "Lie supine with head off bench; tuck chin smoothly toward chest." },
        { name: "Neck Extensions", cue: "Lie prone with light resistance; raise head slowly with control." },
      ],
    },
  ];

  // Expand every muscle group with advanced & niche lifter favorites
  const EXTRA_EXERCISES_BY_GROUP = {
    Chest: [
      { name: "Spoto Press", cue: "Pause barbell 1 inch above chest without touching for starting strength." },
      { name: "Larsen Press", cue: "Press with legs straight out hovering off the floor to eliminate leg drive." },
      { name: "Floor Press", cue: "Press barbell or dumbbells from floor to overload mid-range and lockout." },
      { name: "Svend Press", cue: "Squeeze two weight plates together at chest and press straight out." },
      { name: "Dumbbell Pullover", cue: "Lower dumbbell behind head keeping slight elbow bend for deep pec/lat stretch." },
      { name: "Deficit Push-ups", cue: "Hands on handles/plates to sink chest deeper than normal range of motion." },
      { name: "Low-to-High Cable Fly", cue: "Sweep handles upward from hips to collarbone to target upper pecs." },
      { name: "High-to-Low Cable Fly", cue: "Sweep handles down and across hips to target lower chest fibers." },
      { name: "Machine Chest Press", cue: "Controlled tempo focusing on deep stretch and hard peak contraction." },
      { name: "Guillotine Press", cue: "Wide-grip controlled press toward upper chest for extreme pec stretch." },
    ],
    Biceps: [
      { name: "Bayesian Cable Curl", cue: "Face away from low cable keeping elbow behind torso for peak stretch." },
      { name: "Drag Curl", cue: "Drag barbell straight up torso pulling elbows backward behind ribs." },
      { name: "Incline Hammer Curl", cue: "Neutral grip on incline bench for long-head + brachialis bias." },
      { name: "Cross-Body Hammer Curl", cue: "Curl dumbbell diagonally across chest toward opposite shoulder." },
      { name: "21s Barbell Curl", cue: "7 lower-half reps, 7 upper-half reps, and 7 full-range reps." },
      { name: "Waiter Curl", cue: "Hold one dumbbell flat between both palms for intense inner-bicep peak." },
      { name: "Cable Preacher Curl", cue: "Constant cable tension anchored on a preacher pad." },
    ],
    Triceps: [
      { name: "JM Press", cue: "Hybrid close-grip press and skull crusher lowering bar toward chin/neck." },
      { name: "Tate Press", cue: "Elbows flared wide on flat bench; lower dumbbell ends straight to chest." },
      { name: "Katana Extension", cue: "Overhead cross-body cable extension matching the long head line of pull." },
      { name: "Single-Arm Cross-Body Pushdown", cue: "Pull cable across and down to side keeping upper arm locked." },
      { name: "French Press", cue: "Seated overhead EZ-bar extension lowering deep behind head." },
      { name: "Board Press", cue: "Partial bench press off pad/board to build heavy lockout strength." },
      { name: "Weighted Dips", cue: "Keep torso upright to bias triceps through full lockout with added weight." },
    ],
    Quads: [
      { name: "Pendulum Squat", cue: "Full knee flexion with heels planted and controlled bottom pause." },
      { name: "Belt Squat", cue: "Load hips via belt to hammer quads with zero axial spinal fatigue." },
      { name: "Zercher Squat", cue: "Hold barbell in crook of elbows for huge upper-back and quad demand." },
      { name: "Hatfield Squat", cue: "Safety squat bar holding rack for upright torso and overload." },
      { name: "Spanish Squat", cue: "Loop heavy band behind knees to keep shins vertical under load." },
      { name: "Pause Back Squat", cue: "Hold 2–3 seconds at rock bottom before driving explosively up." },
      { name: "Heel-Elevated Goblet Squat", cue: "Elevate heels on plates to maximize knee travel and quad bias." },
      { name: "Cyclist Squat", cue: "Narrow stance with elevated heels for deep rectus femoris stimulus." },
      { name: "Split Squat (Rear-Foot Flat)", cue: "Control vertical shin/knee angle through full range." },
    ],
    Hamstrings: [
      { name: "Deficit Romanian Deadlift", cue: "Stand on low plate to increase stretch depth on hamstrings." },
      { name: "B-Stance Romanian Deadlift", cue: "Kickstand back foot to train one hamstring intensely with stability." },
      { name: "Single-Leg Romanian Deadlift", cue: "Balance on working leg hinging hips straight back." },
      { name: "Slider Leg Curl", cue: "Keep hips bridged while curling heels inward on sliders." },
      { name: "45-Degree Back Extension (Glute/Ham Bias)", cue: "Round upper back slightly and drive through heels." },
    ],
    Glutes: [
      { name: "B-Stance Hip Thrust", cue: "One leg planted, opposite heel out for unilateral glute overload." },
      { name: "Deficit Reverse Lunge", cue: "Step down from elevated plate for extreme glute stretch." },
      { name: "Kas Glute Bridge", cue: "Short top-half hip thrust pulsing purely through glute contraction." },
    ],
    Calves: [
      { name: "Smith Machine Donkey Calf Raise", cue: "Hinge torso forward on step for maximum gastrocnemius stretch." },
      { name: "Pause Standing Calf Raise", cue: "Hold 2 seconds in full bottom stretch to kill Achilles bounce." },
      { name: "Single-Leg Deficit Calf Raise", cue: "Full range slow eccentric one side at a time." },
    ],
    Core: [
      { name: "Dragon Flag", cue: "Anchor shoulders on bench and lower rigid straight body under control." },
      { name: "Weighted Cable Crunch", cue: "Kneel and flex spine curling ribcage down toward pelvis." },
      { name: "GHD Sit-up", cue: "Full-range hip flexor and abdominal extension (control depth)." },
      { name: "L-Sit Hold", cue: "Support body on parallel bars holding straight legs horizontal." },
    ],
    Neck: [
      { name: "Plate Neck Flexion", cue: "Lie face-up on bench and nod chin gently to chest against light plate." },
      { name: "Plate Neck Extension", cue: "Lie face-down and raise back of head smoothly against light plate." },
      { name: "Neck Harness Extension", cue: "Controlled slow tempo nodding upward with light weight." },
    ],
  };

  BASE_EXERCISE_REPO.forEach((cat) => {
    const extras = EXTRA_EXERCISES_BY_GROUP[cat.group];
    if (extras && extras.length > 0) {
      cat.items.push(...extras);
    }
  });

  const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const WEEKDAYS_LONG = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];

  const PRESETS = {
    pplr: {
      mode: "continuous",
      days: [
        { name: "Push", color: "#38bdf8", isRest: false },
        { name: "Pull", color: "#818cf8", isRest: false },
        { name: "Legs", color: "#34d399", isRest: false },
        { name: "Rest", color: "#94a3b8", isRest: true },
      ],
    },
    ulr: {
      mode: "continuous",
      days: [
        { name: "Upper", color: "#38bdf8", isRest: false },
        { name: "Lower", color: "#34d399", isRest: false },
        { name: "Rest", color: "#94a3b8", isRest: true },
      ],
    },
    ppl: {
      mode: "weekly",
      days: [
        { name: "Push", color: "#38bdf8", isRest: false },
        { name: "Pull", color: "#818cf8", isRest: false },
        { name: "Legs", color: "#34d399", isRest: false },
        { name: "Push", color: "#38bdf8", isRest: false },
        { name: "Pull", color: "#818cf8", isRest: false },
        { name: "Legs", color: "#34d399", isRest: false },
        { name: "Rest", color: "#94a3b8", isRest: true },
      ],
    },
    fullbody: {
      mode: "weekly",
      days: [
        { name: "Full Body A", color: "#38bdf8", isRest: false },
        { name: "Rest", color: "#94a3b8", isRest: true },
        { name: "Full Body B", color: "#818cf8", isRest: false },
        { name: "Rest", color: "#94a3b8", isRest: true },
        { name: "Full Body C", color: "#34d399", isRest: false },
        { name: "Rest", color: "#94a3b8", isRest: true },
        { name: "Rest", color: "#94a3b8", isRest: true },
      ],
    },
    bro: {
      mode: "weekly",
      days: [
        { name: "Chest", color: "#38bdf8", isRest: false },
        { name: "Back", color: "#818cf8", isRest: false },
        { name: "Shoulders", color: "#fbbf24", isRest: false },
        { name: "Legs", color: "#34d399", isRest: false },
        { name: "Arms", color: "#fb7185", isRest: false },
        { name: "Rest", color: "#94a3b8", isRest: true },
        { name: "Rest", color: "#94a3b8", isRest: true },
      ],
    },
  };

export {
  PALETTE, ACCENT_PRESETS, BG_PRESETS, BASE_EXERCISE_REPO, WEEKDAYS_SHORT, WEEKDAYS_LONG,
  PRESETS,
};
