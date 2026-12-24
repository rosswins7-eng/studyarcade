// StudyClash Study Plans — templates + schedule generator.
// Loaded by index.html before app.js; also require()-able in node for tests.
// Modeled on DAT Booster's structure: pick a test date + hours/day, get a
// week-by-week plan in phases (content review -> practice -> full-length &
// review). Every step weaves together a StudyClash module, a game session on
// that same module, and curated YouTube videos — games are the differentiator.
// To add another big-test plan (MCAT, SAT, NCLEX...) add one entry to
// STUDY_PLANS keyed by the exact subject name; the UI and generator are generic.
(function (root) {
  'use strict';
  const ytSearch = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
  const vid = (title, url, by) => ({ title, url, by });
  // Specific videos below were verified live on YouTube (title + channel
  // checked on the watch page). Where a specific video could not be verified,
  // the link is a YouTube search for the exact topic on the named channel —
  // never a guessed video ID.
  const CHAD = "Chad's Prep", BOOT = 'DAT Bootcamp', BOOST = 'DAT Booster';

  const STUDY_PLANS = {
    'DAT Prep': {
      testName: 'DAT',
      icon: '🦷',
      tagline: 'A DAT Booster-style study plan, built on StudyClash games.',
      sections: ['Biology', 'General Chemistry', 'Organic Chemistry', 'Perceptual Ability', 'Reading Comprehension', 'Quantitative Reasoning'],
      // Content units in teaching order. `module` must match the exact module
      // title in the DAT Prep subject so steps link to real content.
      units: [
        { section: 'Biology', module: 'Biology: Cells & Molecular Biology', topic: 'Cell structure, organelles, enzymes & cell division',
          games: ['mole', 'match', 'quiz'],
          videos: [vid('DAT biology: cell structure & organelles', ytSearch('DAT Bootcamp biology cell structure organelles'), BOOT)] },
        { section: 'Biology', module: 'Biology: Genetics, Evolution & Ecology', topic: 'Heredity, molecular genetics, evolution & ecology',
          games: ['match', 'quiz', 'pop'],
          videos: [vid('DAT biology: genetics & heredity', ytSearch('DAT Booster biology genetics heredity'), BOOST)] },
        { section: 'Biology', module: 'Biology: Body Systems & Physiology', topic: 'Circulatory, respiratory, nervous, endocrine & more systems',
          games: ['quiz', 'mole', 'match'],
          videos: [vid('DAT biology: body systems & physiology', ytSearch('DAT Bootcamp biology body systems physiology'), BOOT)] },
        { section: 'Biology', module: 'Biology: Diversity of Life, Development & Behavior', topic: 'Taxonomy, microbes, embryology & animal behavior',
          games: ['match', 'pop', 'quiz'],
          videos: [vid('DAT biology: diversity of life, development & taxonomy', ytSearch('DAT biology diversity of life taxonomy embryology'), BOOT)] },
        { section: 'General Chemistry', module: 'General Chemistry: Atoms, Bonding & the Periodic Table', topic: 'Atomic structure, bonding, hybridization & periodic trends',
          games: ['quiz', 'asteroid', 'match'],
          videos: [vid('Hybridization | sp, sp2, sp3 | 9.3 General Chemistry', 'https://www.youtube.com/watch?v=hQk9xNU_2nU', CHAD),
                   vid("Chad's Prep: atomic structure & periodic table", ytSearch("Chad's Prep atomic structure periodic table general chemistry"), CHAD)] },
        { section: 'General Chemistry', module: 'General Chemistry: Stoichiometry, Solutions & Acids', topic: 'Moles, empirical formulas, solutions, acids, bases & titrations',
          games: ['math', 'quiz', 'asteroid'],
          videos: [vid('Empirical Formula From Mass Percent | 3.3 General Chemistry', 'https://www.youtube.com/watch?v=JmylAjeWKZE', CHAD),
                   vid('Strong Acid-Strong Base Titrations | 17.3a General Chemistry', 'https://www.youtube.com/watch?v=8qs4na0X-YE', CHAD)] },
        { section: 'General Chemistry', module: 'General Chemistry: Gases, Kinetics, Equilibrium & Thermodynamics', topic: 'Gas laws, rates, equilibrium, thermo & spontaneity',
          games: ['math', 'quiz', 'speed'],
          videos: [vid("Chad's Prep: gas laws, kinetics & equilibrium", ytSearch("Chad's Prep gas laws kinetics chemical equilibrium"), CHAD)] },
        { section: 'Organic Chemistry', module: 'Organic Chemistry: Structure & Nomenclature', topic: 'Naming, isomers, functional groups & structure',
          games: ['match', 'type', 'quiz'],
          videos: [vid("Chad's Prep: organic chemistry structure & nomenclature", ytSearch("Chad's Prep organic chemistry nomenclature isomers functional groups"), CHAD)] },
        { section: 'Organic Chemistry', module: 'Organic Chemistry: Reactions & Mechanisms', topic: 'SN1/SN2/E1/E2, additions, carbonyl reactions & mechanisms',
          games: ['match', 'quiz', 'type'],
          videos: [vid("Chad's Prep: SN1 vs SN2 vs E1 vs E2", ytSearch("Chad's Prep SN1 SN2 E1 E2 substitution elimination"), CHAD)] },
        { section: 'Organic Chemistry', module: 'Organic Chemistry: Spectroscopy, Stereochemistry & Lab Techniques', topic: 'R/S, meso, IR & NMR, extraction, distillation & TLC',
          games: ['quiz', 'match', 'mole'],
          videos: [vid("Chad's Prep: stereochemistry, IR & NMR spectroscopy", ytSearch("Chad's Prep organic chemistry stereochemistry spectroscopy NMR IR"), CHAD)] },
        { section: 'Perceptual Ability', module: 'Perceptual Ability: Keyholes & Views', topic: 'Keyholes (apertures) and top-front-end views',
          games: ['speed', 'mole', 'pop'],
          videos: [vid('DAT PAT Keyholes Tutorial by DAT Bootcamp', 'https://www.youtube.com/watch?v=7mdR2Sq7Pb4', BOOT)] },
        { section: 'Perceptual Ability', module: 'Perceptual Ability: Angles, Cubes & Paper Folding', topic: 'Angle ranking, cube counting, hole punching & pattern folding',
          games: ['speed', 'mole', 'quiz'],
          videos: [vid('DAT Bootcamp PAT: angle ranking & cube counting', ytSearch('DAT Bootcamp PAT angle ranking cube counting tutorial'), BOOT),
                   vid('DAT Bootcamp PAT: hole punching & pattern folding', ytSearch('DAT Bootcamp PAT hole punching pattern folding tutorial'), BOOT)] },
        { section: 'Reading Comprehension', module: 'Reading Comprehension: Science Passages I', topic: 'Search & Destroy strategy and timed passage practice',
          games: ['type', 'speed', 'quiz'],
          videos: [vid('DAT Bootcamp: Reading Comprehension strategy (Search & Destroy)', ytSearch('DAT Bootcamp reading comprehension search and destroy strategy'), BOOT)] },
        { section: 'Reading Comprehension', module: 'Reading Comprehension: Science Passages II', topic: 'Inference, tone & detail questions under time pressure',
          games: ['quiz', 'type', 'speed'],
          videos: [vid('DAT reading comprehension: inference & tone questions', ytSearch('DAT reading comprehension tips inference tone questions'), BOOT)] },
        { section: 'Quantitative Reasoning', module: 'Quantitative Reasoning: Algebra, Trig & Probability', topic: 'Algebra, equations, trigonometry & probability',
          games: ['math', 'speed', 'quiz'],
          videos: [vid("Chad's Prep: DAT math — algebra & word problems", ytSearch("Chad's Prep DAT math quantitative reasoning algebra"), CHAD)] },
        { section: 'Quantitative Reasoning', module: 'Quantitative Reasoning: Geometry, Conversions & Word Problems', topic: 'Geometry, unit conversions, rates, percents & interest',
          games: ['math', 'quiz', 'speed'],
          videos: [vid('DAT quantitative reasoning: geometry & word problems', ytSearch('DAT quantitative reasoning geometry conversions word problems'), BOOST)] },
      ],
    },
  };

  const DAY_MS = 24 * 3600 * 1000;
  const iso = (d) => d.toISOString().slice(0, 10);
  const parseDay = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, (m || 1) - 1, d || 1)); };

  // generatePlan(def, { testDate, hoursPerDay, startDate })
  // -> { totalDays, startDate, testDate, hoursPerDay, steps, freeModules }
  // Step: { key, day, date, week, phase, kind, section, title, topic,
  //         modules: [titles], game, videos, minutes, free }
  function generatePlan(def, cfg) {
    const start = parseDay(cfg.startDate || iso(new Date()));
    const test = parseDay(cfg.testDate);
    let totalDays = Math.round((test - start) / DAY_MS) + 1;
    if (!isFinite(totalDays) || totalDays < 7) totalDays = 7;
    if (totalDays > 120) totalDays = 120;
    const hours = [2, 4, 6].includes(+cfg.hoursPerDay) ? +cfg.hoursPerDay : 4;
    const p1End = Math.max(2, Math.floor(totalDays * 0.55));
    const p2End = Math.max(p1End + 1, Math.floor(totalDays * 0.85));
    const units = def.units;
    const patUnits = units.filter((u) => u.section === 'Perceptual Ability');
    const steps = [];
    let seq = 0;
    const push = (day, phase, kind, data) => {
      const date = new Date(start.getTime() + day * DAY_MS);
      steps.push(Object.assign({
        key: 'd' + day + 's' + seq++, day, date: iso(date),
        week: Math.floor(day / 7) + 1, phase, kind,
        modules: [], game: null, videos: [], minutes: 60, free: false,
      }, data));
    };
    const gameFor = (unit, n) => unit.games[n % unit.games.length];

    // ---- Phase 1: content review (units in order, PAT drill daily) ----
    const unitsPerDay = hours >= 4 ? 2 : 1;
    let ui = 0; // unit cursor
    const seenCount = {};
    for (let day = 0; day < p1End; day++) {
      if (day === p1End - 1) {
        // Game-based review day closing the phase.
        const mods = units.slice(0, Math.min(units.length, (p1End - 1) * unitsPerDay + unitsPerDay)).map((u) => u.module);
        push(day, 1, 'review', {
          section: 'Review', title: '🎮 Game Review Day — lock in Phase 1',
          topic: 'Replay this phase\'s modules in Match Pairs and Mole Mash until the terms feel automatic.',
          modules: mods.slice(0, 4), game: 'match', minutes: hours * 45,
          videos: [],
        });
        continue;
      }
      for (let k = 0; k < unitsPerDay; k++) {
        const unit = units[ui % units.length];
        const pass = Math.floor(ui / units.length);
        ui++;
        seenCount[unit.module] = (seenCount[unit.module] || 0) + 1;
        push(day, 1, 'unit', {
          section: unit.section,
          title: (pass ? 'Second pass: ' : '') + unit.module.replace(/^.*?: /, ''),
          topic: unit.topic, modules: [unit.module],
          game: gameFor(unit, seenCount[unit.module] - 1),
          videos: unit.videos, minutes: hours >= 4 ? 100 : 85,
        });
      }
      // Daily PAT micro-drill (Booster-style: a little PAT every day).
      const pat = patUnits[day % patUnits.length];
      push(day, 1, 'drill', {
        section: 'Perceptual Ability', title: 'PAT daily drill (15 min)',
        topic: pat.topic, modules: [pat.module],
        game: gameFor(pat, day), videos: day === 0 ? pat.videos : [], minutes: 15,
      });
    }

    // ---- Phase 2: practice (section rotations + timed game sessions) ----
    const sections = def.sections;
    for (let day = p1End; day < p2End; day++) {
      if (day === p2End - 1) {
        push(day, 2, 'review', {
          section: 'Review', title: '🎮 Game Review Day — mixed boss battles',
          topic: 'Combine two modules per run in Quiz Boss Battle; note every miss — those topics get Phase 3 priority.',
          modules: units.slice(0, 4).map((u) => u.module), game: 'quiz', minutes: hours * 45, videos: [],
        });
        continue;
      }
      const sec = sections[(day - p1End) % sections.length];
      const secUnits = units.filter((u) => u.section === sec);
      const unit = secUnits[(day - p1End) % secUnits.length];
      push(day, 2, 'practice', {
        section: sec, title: sec + ' practice — timed rounds',
        topic: 'Timed practice on ' + unit.topic.toLowerCase() + '. Play it like the real section: no pausing.',
        modules: [unit.module], game: 'quiz', videos: unit.videos.slice(0, 1), minutes: hours >= 4 ? 110 : 80,
      });
      const pat = patUnits[day % patUnits.length];
      push(day, 2, 'drill', {
        section: 'Perceptual Ability', title: 'PAT daily drill (15 min)',
        topic: pat.topic, modules: [pat.module], game: gameFor(pat, day + 1), videos: [], minutes: 15,
      });
    }

    // ---- Phase 3: full-length simulations + targeted review ----
    for (let day = p2End; day < totalDays; day++) {
      const last = day === totalDays - 1;
      if (last) {
        push(day, 3, 'final', {
          section: 'Test Day', title: '🧘 Light review — test day is next',
          topic: 'Skim your missed-question topics, lay out your ID and test-center plan, and stop early. Sleep is the highest-yield prep now.',
          modules: [units[0].module], game: 'pop', videos: [], minutes: 30,
        });
      } else if ((day - p2End) % 2 === 0) {
        push(day, 3, 'full', {
          section: 'Full-Length', title: '📝 Full-length simulation',
          topic: 'One full pass through every section, timed, in test order: sciences → PAT → reading → QR. Review every miss the same day.',
          modules: units.slice(0, 6).map((u) => u.module), game: 'quiz', videos: [], minutes: 270,
        });
      } else {
        const unit = units[(day * 3) % units.length];
        push(day, 3, 'review', {
          section: unit.section, title: '🎯 Weak-area review: ' + unit.module.replace(/^.*?: /, ''),
          topic: 'Attack your most-missed topic with games, then re-watch the lesson video.',
          modules: [unit.module], game: gameFor(unit, day), videos: unit.videos, minutes: hours * 40,
        });
      }
    }

    // Free taste: the first 2 distinct modules in the plan's MAIN steps are
    // free for everyone; every later module's steps are Pro (see app.js
    // gating). Daily PAT drills ride along free on days that contain a free
    // main step, so the free taste reads as "the first couple of modules,"
    // not a wall of locks on day one.
    const freeModules = [];
    for (const s of steps) {
      if (s.kind === 'drill') continue;
      for (const m of s.modules) if (!freeModules.includes(m)) freeModules.push(m);
      if (freeModules.length >= 2) break;
    }
    const freeDays = new Set(steps.filter((s) => s.kind !== 'drill' && freeModules.includes(s.modules[0])).map((s) => s.day));
    for (const s of steps) s.free = freeModules.includes(s.modules[0]) || (s.kind === 'drill' && freeDays.has(s.day));

    return { totalDays, startDate: iso(start), testDate: cfg.testDate, hoursPerDay: hours, steps, freeModules };
  }

  // planMilestones(gen, doneSet) -> which Study Plan cosmetic rewards the
  // progress has earned. Shared by the browser (rewards strip + profile
  // picker) and the server (PATCH /api/auth/profile enforcement) so the two
  // never drift. Milestones:
  //   module1: every Phase 1 (content review) unit step of the plan's first
  //            module is done. That module sits entirely inside the free
  //            allowance, so the reward is earnable without Pro.
  //   half:    >= 50% of all plan steps done.
  //   full:    every plan step done.
  function planMilestones(gen, done) {
    const steps = (gen && gen.steps) || [];
    const total = steps.length;
    const doneCount = steps.filter((s) => done.has(s.key)).length;
    const firstModule = (gen && gen.freeModules && gen.freeModules[0]) || null;
    const modSteps = firstModule
      ? steps.filter((s) => s.phase === 1 && s.kind === 'unit' && s.modules[0] === firstModule)
      : [];
    const moduleDone = modSteps.filter((s) => done.has(s.key)).length;
    return {
      total, doneCount,
      pct: total ? doneCount / total : 0,
      firstModule, moduleSteps: modSteps.length, moduleDone,
      module1: modSteps.length > 0 && moduleDone === modSteps.length,
      half: total > 0 && doneCount * 2 >= total,
      full: total > 0 && doneCount === total,
    };
  }

  const api = { STUDY_PLANS, generatePlan, planMilestones };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.STUDY_PLANS = STUDY_PLANS;
  root.generateStudyPlan = generatePlan;
  root.planMilestones = planMilestones;
})(typeof window !== 'undefined' ? window : globalThis);
