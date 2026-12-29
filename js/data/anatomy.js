
  function mapMuscleToSvgZone(name) {
    const g = String(name || "").trim().toLowerCase();
    if (!g) return null;
    if (g === "chest" || g.includes("pec")) return "Chest";
    if (g === "back" || g === "lats" || g === "upper back" || g === "lower back" || g === "traps") return "Back";
    if (g === "shoulders" || g.includes("delt")) return "Shoulders";
    if (g === "biceps") return "Biceps";
    if (g === "triceps") return "Triceps";
    if (g === "forearms") return "Forearms";
    if (g === "core" || g === "obliques" || g === "abs") return "Core";
    if (g === "quads" || g === "adductors" || g === "hip flexors") return "Quads";
    if (g === "hamstrings") return "Hamstrings";
    if (g === "glutes" || g === "abductors") return "Glutes";
    if (g === "calves") return "Calves";
    if (g === "chins" || g === "tibialis" || g === "shins") return "Chins";
    if (g === "neck") return "Neck";
    return name;
  }

  function getAnatomyStyle() {
    try {
      return localStorage.getItem("plift_anatomy_style") === "classic" ? "classic" : "detailed";
    } catch {
      return "detailed";
    }
  }

  function createDetailedAnatomySVG(primaryInput = null, secondaryGroups = [], interactive = false) {
    const rawPrimary = Array.isArray(primaryInput)
      ? primaryInput
      : primaryInput
      ? [primaryInput]
      : [];
    const rawSecondary = Array.isArray(secondaryGroups) ? secondaryGroups : [];

    // Expand broad legacy groups (Back, Shoulders, Chins) to their detailed anatomical sub-muscles
    const expandGroup = (name) => {
      const g = String(name || "").trim().toLowerCase();
      if (g === "back") return ["Lats", "Upper Back", "Lower Back", "Traps"];
      if (g === "shoulders") return ["Front Delts", "Side Delts", "Rear Delts"];
      if (g === "chins" || g === "shins") return ["Tibialis"];
      if (g === "abs") return ["Core"];
      if (g === "legs") return ["Quads", "Hamstrings", "Glutes", "Calves"];
      if (g === "arms") return ["Biceps", "Triceps", "Forearms"];
      return [name];
    };

    const primarySet = new Set(rawPrimary.flatMap(expandGroup).map((s) => String(s).toLowerCase()));
    const secondarySet = new Set(rawSecondary.flatMap(expandGroup).map((s) => String(s).toLowerCase()));

    const cls = (group) => {
      const key = group.toLowerCase();
      const c = ["anatomy-muscle"];
      if (primarySet.has(key)) c.push("is-hit");
      else if (secondarySet.has(key)) c.push("is-secondary");
      if (interactive) c.push("is-clickable");
      return c.join(" ");
    };
    const attr = (group) =>
      interactive ? `data-group="${group}" role="button" tabindex="0" aria-label="Filter by ${group}"` : "";

    // Mirror any M/L/C/Q/Z path with x,y pairs across centerline cx = 68 for exact bilateral symmetry
    const mirrorPath = (d) =>
      d.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g, (_, x, y) => `${+(136 - parseFloat(x)).toFixed(1)},${y}`);
    const pair = (group, leftD) => {
      const c = cls(group);
      const a = attr(group);
      return `<path class="${c}" d="${leftD}" ${a}/><path class="${c}" d="${mirrorPath(leftD)}" ${a}/>`;
    };
    const detailPair = (leftD) =>
      `<path class="anatomy-detail" d="${leftD}" fill="none"/><path class="anatomy-detail" d="${mirrorPath(leftD)}" fill="none"/>`;

    // Heroic 3D-matched Classic Physique silhouette (cx = 68, y = 6..220):
    // Steep hooded traps, wide capped delts, thick arms, razor-tight waist & V-pelvis,
    // explosive X-frame quad sweep, pinched athletic knees, high diamond calves, lean ankles & power-stance feet.
    const headBase = `
      <path class="anatomy-base" d="M59.4,16.6 C58.1,17 58.1,20.8 59.6,21.6 Z"/>
      <path class="anatomy-base" d="M76.6,16.6 C77.9,17 77.9,20.8 76.4,21.6 Z"/>
      <path class="anatomy-base" d="M68,6.2 C74.1,6.2 77.2,10.6 76.8,17.6 C76.6,21.8 75,25.8 72.7,28.8 C71.1,30.8 69.7,31.8 68,31.8 C66.3,31.8 64.9,30.8 63.3,28.8 C61,25.8 59.4,21.8 59.2,17.6 C58.8,10.6 61.9,6.2 68,6.2 Z"/>`;

    const bodyBase = `
      <path class="anatomy-base" d="
        M68,29.8 L74.2,29.8
        C75,32.8 77.2,34.8 81.2,36.8
        C86.8,39.2 92.6,40.4 98.4,42
        C105.6,44 110.2,49.4 110.2,57.4
        C110.2,61.2 108.8,64 108.2,66
        C110.8,72.4 112.2,79.8 111.2,86.8
        C110.8,89.4 113,94.2 114,99.8
        C114.8,105.4 114.4,111.2 113.8,116
        C115,119.2 115.6,123.2 114.4,127.4
        C113.8,129.4 112.2,130.1 111,129
        C110.2,128 109.8,125.6 109.2,123.4
        C108.4,124 107.3,123.8 107.1,122.2
        C106.9,120.2 108,118 108.5,115.6
        C107,109.6 104.8,102.4 102.6,94.6
        C101.6,90.8 100.4,88.6 100.2,86.2
        C99.2,78.8 97.6,71.4 95.8,64.6
        L94.6,65.8
        C95,73.4 91.2,82 86.4,89.6
        C84.8,93 84.4,97.2 85.2,101.8
        C86,106.2 87.2,110 89.2,114.6
        C93.8,122.4 96.4,132.4 94.8,142.8
        C93.4,150.6 90.4,156.4 89.2,161.4
        C92.4,167.2 94.4,174.2 92.6,182.6
        C90.6,191.2 87.4,198.6 86.8,205.8
        C88.8,209.6 92.8,213.4 94.6,216.2
        C95.4,217.8 93.8,219.4 90.4,219.4
        L82.4,219.4
        C80.2,219.4 79.4,218 80,215.8
        C80.8,212.2 81.2,208.6 81.2,204.4
        C79.8,197.4 76.2,189.6 75.8,180.8
        C75.5,174.2 77.6,168.4 79,162.4
        C78,157.2 76.4,151.4 75.2,144.4
        C73.4,133.8 71.8,124.2 70,117.4
        C69.2,116.4 68.6,116 68,116
        C67.4,116 66.8,116.4 66,117.4
        C64.2,124.2 62.6,133.8 60.8,144.4
        C59.6,151.4 58,157.2 57,162.4
        C58.4,168.4 60.5,174.2 60.2,180.8
        C59.8,189.6 56.2,197.4 54.8,204.4
        C54.8,208.6 55.2,212.2 56,215.8
        C56.6,218 55.8,219.4 53.6,219.4
        L45.6,219.4
        C42.2,219.4 40.6,217.8 41.4,216.2
        C43.2,213.4 47.2,209.6 49.2,205.8
        C48.6,198.6 45.4,191.2 43.4,182.6
        C41.6,174.2 43.6,167.2 46.8,161.4
        C45.6,156.4 42.6,150.6 41.2,142.8
        C39.6,132.4 42.2,122.4 46.8,114.6
        C48.8,110 50,106.2 50.8,101.8
        C51.6,97.2 51.2,93 49.6,89.6
        C44.8,82 41,73.4 41.4,65.8
        L40.2,64.6
        C38.4,71.4 36.8,78.8 35.8,86.2
        C35.6,88.6 34.4,90.8 33.4,94.6
        C31.2,102.4 29,109.6 27.5,115.6
        C28,118 29.1,120.2 28.9,122.2
        C28.7,123.8 27.6,124 26.8,123.4
        C26.2,125.6 25.8,128 25,129
        C23.8,130.1 22.2,129.4 21.6,127.4
        C20.4,123.2 21,119.2 22.2,116
        C21.6,111.2 21.2,105.4 22,99.8
        C23,94.2 25.2,89.4 24.8,86.8
        C23.8,79.8 25.2,72.4 27.8,66
        C27.2,64 25.8,61.2 25.8,57.4
        C25.8,49.4 30.4,44 37.6,42
        C43.4,40.4 49.2,39.2 54.8,36.8
        C58.8,34.8 61,32.8 61.8,29.8 Z"/>`;

    return `
      <svg class="anatomy-svg is-detailed" viewBox="0 0 284 240" aria-hidden="${interactive ? "false" : "true"}">
        <!-- FRONT ANATOMICAL FIGURE (3D-Matched Classic Physique Bodybuilder) -->
        <g transform="translate(2, 2)">
          ${headBase}
          ${bodyBase}

          <!-- Neck (Thick Athletic Sternocleidomastoid V) -->
          ${pair("Neck", "M62,30.6 L67.4,32.4 L67.6,41.8 L61.6,39.4 C61.2,36.2 61.4,33.2 62,30.6 Z")}

          <!-- Upper Traps (High Steep Hooded Slope) -->
          ${pair("Traps", "M60.8,33.4 C55.6,37.4 49,40.2 41,42.4 L54.6,43.4 C58.6,42.2 61,40.4 61.8,38.8 Z")}

          <!-- Clavicle & Adonis Belt / Knee Anatomical Detail Lines -->
          <path class="anatomy-clavicle" d="M64.2,43 Q53.4,41 41.8,44.2" fill="none"/>
          <path class="anatomy-clavicle" d="M71.8,43 Q82.6,41 94.2,44.2" fill="none"/>
          ${detailPair("M48.8,160.2 Q52.4,157.8 55.6,160.4 Q52.4,163.4 48.8,160.2 Z")}

          <!-- Side Delts (Massive Broad Capped 3D Deltoid) -->
          ${pair("Side Delts", "M38.2,43 C30.6,45.2 26.8,51.2 27.4,59.4 C27.8,62.4 29.8,64 33.2,63.2 C34,56 36.4,49.2 41,45 Z")}

          <!-- Front Delts (Thick Anterior Cap) -->
          ${pair("Front Delts", "M41.4,44.4 C37,49 35.2,56 36,62.8 C40.2,62 43.4,59.6 45,56.2 C45.8,51.8 45.4,47.4 44.6,44.4 Z")}

          <!-- Chest (Massive Full Rounded Classic Physique Pecs) -->
          ${pair("Chest", "M45.8,45 C52.8,43.2 61.2,44.4 67.1,47.6 L67.1,67.6 C60.2,70.6 50.2,69.4 44.4,63.6 C43.2,56.8 44,50 45.8,45 Z")}

          <!-- Lats (Sweeping Front Cobra V-Taper Wings) -->
          ${pair("Lats", "M42.6,64.8 L49,69.4 L49.8,86.8 L47.2,87.4 C42.4,80.4 40.8,72.2 42.6,64.8 Z")}

          <!-- Serratus Anterior (Rib Bands beneath Outer Pecs) -->
          ${pair("Obliques", "M49.6,69.6 L56.8,71.4 L56.2,74 L49.4,72.2 Z")}
          ${pair("Obliques", "M50,74 L57.4,75.6 L56.8,78.2 L49.8,76.6 Z")}
          ${pair("Obliques", "M50.6,78.4 L57.8,79.8 L57.2,82.4 L50.4,81 Z")}

          <!-- Biceps (Thick Bulging Peaked Upper Arm) -->
          ${pair("Biceps", "M29,64.8 C25.8,71.8 25.4,80 28,87.4 L36.4,85.6 C38.2,78 39.4,70.6 38,63.8 Z")}

          <!-- Forearms (Popping Brachioradialis Taper) -->
          ${pair("Forearms", "M27,89.6 C23.8,96.8 22.4,105.2 23,114 L27.4,114.4 C29.8,105.8 33,97.2 35,89.2 Z")}

          <!-- Core (Deeply Sculpted 6-Pack + Narrow Lower Taper) -->
          <rect class="${cls("Core")}" x="60.6" y="70.4" width="6.7" height="8" rx="2.5" ${attr("Core")}/>
          <rect class="${cls("Core")}" x="68.7" y="70.4" width="6.7" height="8" rx="2.5" ${attr("Core")}/>
          <rect class="${cls("Core")}" x="60.8" y="79.8" width="6.5" height="8" rx="2.5" ${attr("Core")}/>
          <rect class="${cls("Core")}" x="68.7" y="79.8" width="6.5" height="8" rx="2.5" ${attr("Core")}/>
          <rect class="${cls("Core")}" x="61.2" y="89.2" width="6.1" height="8.4" rx="2.5" ${attr("Core")}/>
          <rect class="${cls("Core")}" x="68.7" y="89.2" width="6.1" height="8.4" rx="2.5" ${attr("Core")}/>
          <path class="${cls("Core")}" d="M61.8,99.2 L74.2,99.2 L71.2,110.2 Q68,113.2 64.8,110.2 Z" ${attr("Core")}/>

          <!-- External Obliques (Razor-Tight Taper + Adonis V-Line) -->
          ${pair("Obliques", "M51.6,83.4 L59.4,83.8 L59.8,98.6 L52.2,102.6 C50.6,96.2 50.4,89.6 51.6,83.4 Z")}

          <!-- Hip Flexors (Deep V-Pelvis / TFL Tie-in) -->
          ${pair("Hip Flexors", "M51.8,104 L60,105.4 L57.4,115.6 L48.2,112.4 Z")}

          <!-- Quads (Explosive Outer Vastus Lateralis Sweep + Rectus Femoris + Bulbous VMO Teardrop) -->
          ${pair("Quads", "M47.4,114.4 C41.2,125 40.6,138.6 45.6,151.8 L51.4,151 C49.4,137.8 50.4,125.4 53,115 Z")}
          ${pair("Quads", "M54,115.8 L59.2,117.6 C59.4,129.6 58.2,141.6 56.2,152.2 Q53.6,154.4 51.8,151.4 C51.4,139.6 52.4,127.4 54,115.8 Z")}
          ${pair("Quads", "M60.2,135.4 C61.2,142.2 60.4,149.4 57.8,155.8 C55.2,157.4 52.8,155.8 53,152.2 C55.6,147.2 58.2,141.6 60.2,135.4 Z")}

          <!-- Adductors (Inner Thigh) -->
          ${pair("Adductors", "M59.4,116.8 L65.2,119.4 C63.8,127.8 62.6,134.8 60.8,139.4 L59.6,134.8 Z")}

          <!-- Tibialis (Sculpted Anterior Shin) -->
          ${pair("Tibialis", "M48.4,167.2 C47,177.8 48.2,190.4 50.8,202.4 L54.6,202.4 C55.2,190 55,177.8 53.6,167.2 Z")}

          <!-- Calves (Explosive High Diamond Inner & Outer Gastrocnemius Peek) -->
          ${pair("Calves", "M54.8,167.6 C59.4,173 60.4,182 57,191.4 L55,186.6 Z")}
          ${pair("Calves", "M47.4,166.4 C43.6,172 43.2,179.4 45.8,186.8 L47.6,181.2 Z")}
        </g>

        <!-- BACK ANATOMICAL FIGURE (Matching 3D Classic Physique Silhouette) -->
        <g transform="translate(146, 2)">
          ${headBase}
          ${bodyBase}

          <!-- Neck (Back) -->
          <path class="${cls("Neck")}" d="M61.8,29.8 Q68,31.8 74.2,29.8 L75.2,37 Q68,39.2 60.8,37 Z" ${attr("Neck")}/>

          <!-- Traps (Thick Steep Hooded Diamond Upper & Mid Traps) -->
          <path class="${cls("Traps")}" d="M60.4,35 L75.6,35 L94.2,43.2 C88.2,50 81.4,56.8 74.4,64.2 L68,72.4 L61.6,64.2 C54.6,56.8 47.8,50 41.8,43.2 Z" ${attr("Traps")}/>

          <!-- Side Delts (Massive Outer Cap) -->
          ${pair("Side Delts", "M38.2,43 C30.6,45.2 26.8,51.2 27.4,59.4 C27.8,62.4 29.8,64 33.2,63.2 C34,56 36.4,49.2 41,45 Z")}

          <!-- Rear Delts -->
          ${pair("Rear Delts", "M41.4,44.4 C37,49 35.4,55.6 36.6,61.8 C41,61 44.4,58.8 45.8,55.6 C46.4,51.2 45.8,47.2 44.6,44.6 Z")}

          <!-- Upper Back (Infraspinatus, Teres Major & Rhomboids) -->
          ${pair("Upper Back", "M47,49.6 L61,60 L61,70.2 L44,64.2 C44.2,58.8 45.4,53.6 47,49.6 Z")}

          <!-- Lats (Wide Sweeping Cobra Wings tapering to Tight Waist) -->
          ${pair("Lats", "M42.4,64.2 L60.6,71.4 L60.6,90.4 L50.8,94.6 C44.4,85 40.8,74.4 42.4,64.2 Z")}

          <!-- Lower Back (Christmas-Tree Erector Spinae) -->
          ${pair("Lower Back", "M60.8,79.6 L66.8,79.6 L66.8,101.8 L57.2,100 C58.2,93.2 59.4,86.2 60.8,79.6 Z")}

          <!-- Triceps (Massive Horseshoe Lateral & Long Heads) -->
          ${pair("Triceps", "M28.4,64.6 C25,71.8 25.2,80.2 28.4,87.4 L37,85 C38.8,77.6 38.8,70.2 37,63.6 Z")}

          <!-- Forearms (Back) -->
          ${pair("Forearms", "M27,89.6 C23.8,96.8 22.4,105.2 23,114 L27.4,114.4 C29.8,105.8 33,97.2 35,89.2 Z")}

          <!-- Abductors (Gluteus Medius) -->
          ${pair("Abductors", "M51.2,100.2 L56.8,102.4 L53,111.8 L48.8,109.6 Z")}

          <!-- Glutes (Compact Striated Athletic Glutes) -->
          ${pair("Glutes", "M55.8,102.6 C60.4,101.4 64.6,102.8 67.2,106 L67.2,120.8 C59,123.6 52.4,120.6 50.2,114.4 C50.2,108 52.4,104.2 55.8,102.6 Z")}

          <!-- Hamstrings (Explosive Split Biceps Femoris & Semitendinosus) -->
          ${pair("Hamstrings", "M47.6,119.6 L54.4,121.4 C54,134.2 53,146.2 51.4,156.4 C48.2,156.8 46.2,154.2 44.8,150.2 C41.6,140.4 42.6,129.6 47.6,119.6 Z")}
          ${pair("Hamstrings", "M55.6,121.8 L62.6,123.2 C62.2,135.8 60.4,147.2 57.8,156.6 C55.6,157.8 53.6,157.4 52.4,156 C54,145.8 55.2,134.2 55.6,121.8 Z")}

          <!-- Calves (Explosive High Diamond Split Gastrocnemius + Achilles Taper) -->
          ${pair("Calves", "M47.2,165.4 C49.4,162.8 52,163.2 53.2,166.4 L51.8,194 C48.2,192 44.6,185.8 44,178.4 C43.4,173 45,168.2 47.2,165.4 Z")}
          ${pair("Calves", "M54.2,166.4 C56.4,163.6 58.6,165.6 59.4,170.2 C60.4,177.8 58.8,186.8 55.2,194.2 L52.6,194.4 Z")}
          ${detailPair("M52.2,195.4 L51.8,207.2")}
        </g>

        <text class="anatomy-view-label" x="70" y="234" text-anchor="middle">Front</text>
        <text class="anatomy-view-label" x="214" y="234" text-anchor="middle">Back</text>
      </svg>
    `;
  }

  function createAnatomySVG(primaryInput = null, secondaryGroups = [], interactive = false) {
    if (getAnatomyStyle() === "detailed") {
      return createDetailedAnatomySVG(primaryInput, secondaryGroups, interactive);
    }
    const rawPrimary = Array.isArray(primaryInput)
      ? primaryInput
      : primaryInput
      ? [primaryInput]
      : [];
    const primaryZones = new Set(rawPrimary.map(mapMuscleToSvgZone).filter(Boolean));
    const secondaryZones = new Set((secondaryGroups || []).map(mapMuscleToSvgZone).filter(Boolean));
    const cls = (group) => {
      const c = ["anatomy-muscle"];
      if (primaryZones.has(group)) c.push("is-hit");
      else if (secondaryZones.has(group)) c.push("is-secondary");
      if (interactive) c.push("is-clickable");
      return c.join(" ");
    };
    const attr = (group) => (interactive ? `data-group="${group}" role="button" tabindex="0" aria-label="Filter by ${group}"` : "");

    return `
      <svg class="anatomy-svg" viewBox="0 0 220 158" aria-hidden="${interactive ? "false" : "true"}">
        <!-- FRONT SILHOUETTE -->
        <g transform="translate(0, 4)">
          <circle class="anatomy-base" cx="55" cy="14" r="10"/>
          <rect class="anatomy-base" x="50" y="22" width="10" height="8" rx="3"/>
          <path class="anatomy-base" d="M36 31 Q55 25 74 31 L70 76 Q55 82 40 76 Z"/>
          <!-- Arms & Forearms -->
          <path class="anatomy-base" d="M34 34 L21 68 L17 92 L24 94 L30 70 L39 46 Z"/>
          <path class="anatomy-base" d="M76 34 L89 68 L93 92 L86 94 L80 70 L71 46 Z"/>
          <!-- Legs -->
          <path class="anatomy-base" d="M41 75 L54 75 L52 138 L44 138 L39 102 Z"/>
          <path class="anatomy-base" d="M56 75 L69 75 L71 102 L66 138 L58 138 Z"/>

          <!-- Shoulders (Front) -->
          <ellipse class="${cls("Shoulders")}" cx="35" cy="36" rx="7" ry="6" ${attr("Shoulders")}/>
          <ellipse class="${cls("Shoulders")}" cx="75" cy="36" rx="7" ry="6" ${attr("Shoulders")}/>
          <!-- Chest -->
          <path class="${cls("Chest")}" d="M40 34 Q47 32 54 36 L54 49 Q46 51 39 46 Z" ${attr("Chest")}/>
          <path class="${cls("Chest")}" d="M70 34 Q63 32 56 36 L56 49 Q64 51 71 46 Z" ${attr("Chest")}/>
          <!-- Biceps -->
          <ellipse class="${cls("Biceps")}" cx="30" cy="52" rx="4.6" ry="9" transform="rotate(14 30 52)" ${attr("Biceps")}/>
          <ellipse class="${cls("Biceps")}" cx="80" cy="52" rx="4.6" ry="9" transform="rotate(-14 80 52)" ${attr("Biceps")}/>
          <!-- Core -->
          <rect class="${cls("Core")}" x="47" y="51" width="16" height="24" rx="4" ${attr("Core")}/>
          <!-- Quads -->
          <path class="${cls("Quads")}" d="M42 78 L53 78 L52 108 L43 108 Z" ${attr("Quads")}/>
          <path class="${cls("Quads")}" d="M57 78 L68 78 L67 108 L58 108 Z" ${attr("Quads")}/>
          <!-- Neck (Front) -->
          <rect class="${cls("Neck")}" x="50" y="22" width="10" height="8" rx="3" ${attr("Neck")}/>
          <!-- Forearms (Front) -->
          <ellipse class="${cls("Forearms")}" cx="23" cy="76" rx="3.4" ry="11" transform="rotate(14 23 76)" ${attr("Forearms")}/>
          <ellipse class="${cls("Forearms")}" cx="87" cy="76" rx="3.4" ry="11" transform="rotate(-14 87 76)" ${attr("Forearms")}/>
          <!-- Chins / Shins (Front) -->
          <ellipse class="${cls("Chins")}" cx="47" cy="122" rx="4.2" ry="11" ${attr("Chins")}/>
          <ellipse class="${cls("Chins")}" cx="63" cy="122" rx="4.2" ry="11" ${attr("Chins")}/>
        </g>

        <!-- BACK SILHOUETTE -->
        <g transform="translate(110, 4)">
          <circle class="anatomy-base" cx="55" cy="14" r="10"/>
          <rect class="anatomy-base" x="50" y="22" width="10" height="8" rx="3"/>
          <path class="anatomy-base" d="M36 31 Q55 25 74 31 L70 76 Q55 82 40 76 Z"/>
          <!-- Arms -->
          <path class="anatomy-base" d="M34 34 L21 68 L17 92 L24 94 L30 70 L39 46 Z"/>
          <path class="anatomy-base" d="M76 34 L89 68 L93 92 L86 94 L80 70 L71 46 Z"/>
          <!-- Legs -->
          <path class="anatomy-base" d="M41 75 L54 75 L52 138 L44 138 L39 102 Z"/>
          <path class="anatomy-base" d="M56 75 L69 75 L71 102 L66 138 L58 138 Z"/>

          <!-- Shoulders (Rear) -->
          <ellipse class="${cls("Shoulders")}" cx="35" cy="36" rx="7" ry="6" ${attr("Shoulders")}/>
          <ellipse class="${cls("Shoulders")}" cx="75" cy="36" rx="7" ry="6" ${attr("Shoulders")}/>
          <!-- Back (Traps + Lats) -->
          <path class="${cls("Back")}" d="M40 33 L70 33 L67 66 L55 70 L43 66 Z" ${attr("Back")}/>
          <!-- Triceps -->
          <ellipse class="${cls("Triceps")}" cx="30" cy="52" rx="4.6" ry="9" transform="rotate(14 30 52)" ${attr("Triceps")}/>
          <ellipse class="${cls("Triceps")}" cx="80" cy="52" rx="4.6" ry="9" transform="rotate(-14 80 52)" ${attr("Triceps")}/>
          <!-- Glutes -->
          <ellipse class="${cls("Glutes")}" cx="48" cy="76" rx="8" ry="8" ${attr("Glutes")}/>
          <ellipse class="${cls("Glutes")}" cx="62" cy="76" rx="8" ry="8" ${attr("Glutes")}/>
          <!-- Hamstrings -->
          <path class="${cls("Hamstrings")}" d="M42 84 L53 84 L52 108 L43 108 Z" ${attr("Hamstrings")}/>
          <path class="${cls("Hamstrings")}" d="M57 84 L68 84 L67 108 L58 108 Z" ${attr("Hamstrings")}/>
          <!-- Neck (Back) -->
          <rect class="${cls("Neck")}" x="50" y="22" width="10" height="8" rx="3" ${attr("Neck")}/>
          <!-- Forearms (Back) -->
          <ellipse class="${cls("Forearms")}" cx="23" cy="76" rx="3.4" ry="11" transform="rotate(14 23 76)" ${attr("Forearms")}/>
          <ellipse class="${cls("Forearms")}" cx="87" cy="76" rx="3.4" ry="11" transform="rotate(-14 87 76)" ${attr("Forearms")}/>
          <!-- Calves (Back) -->
          <ellipse class="${cls("Calves")}" cx="47" cy="122" rx="4.5" ry="11" ${attr("Calves")}/>
          <ellipse class="${cls("Calves")}" cx="63" cy="122" rx="4.5" ry="11" ${attr("Calves")}/>
        </g>

        <text class="anatomy-view-label" x="55" y="154" text-anchor="middle">Front</text>
        <text class="anatomy-view-label" x="165" y="154" text-anchor="middle">Back</text>
      </svg>
    `;
  }

export { mapMuscleToSvgZone, getAnatomyStyle, createAnatomySVG };
