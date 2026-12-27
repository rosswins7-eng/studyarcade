// StudyClash PAT Trainer — procedurally generated Perceptual Ability drills.
// The real DAT's PAT is a volume game: Booster, Bootcamp and Crack DAT all
// sell unlimited PAT generators (PATBooster alone is $49/mo). Ours generate
// fresh Angle Ranking, Hole Punching and Cube Counting items in the browser —
// every answer is computed from the generated figure, never hand-written, so
// the supply is endless and always verifiable. No competitor content is used;
// these are original implementations of the standard DAT item formats.
// Loaded by index.html before app.js; the pure generators are require()-able
// in node for tests (same pattern as plans.js).
(function (root) {
  'use strict';

  // ---------- tiny utils ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---------- Angle Ranking ----------
  // Four angles, measures far enough apart (>= 9 deg) that the ranking is
  // unambiguous, drawn at random rotations. Rank smallest -> largest.
  function angleSvg(deg, rot) {
    const cx = 60, cy = 62, r = 46;
    const a1 = (rot * Math.PI) / 180, a2 = ((rot + deg) * Math.PI) / 180;
    const p = (a) => (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy - r * Math.sin(a)).toFixed(1);
    const arcR = 17;
    const arcMid = ((rot + deg / 2) * Math.PI) / 180;
    return `<svg viewBox="0 0 120 124" class="pat-svg" role="img" aria-label="angle">`
      + `<line x1="${cx}" y1="${cy}" x2="${p(a1).split(',')[0]}" y2="${p(a1).split(',')[1]}" stroke="#ffd166" stroke-width="4" stroke-linecap="round"/>`
      + `<line x1="${cx}" y1="${cy}" x2="${p(a2).split(',')[0]}" y2="${p(a2).split(',')[1]}" stroke="#00d4ff" stroke-width="4" stroke-linecap="round"/>`
      + `<circle cx="${cx}" cy="${cy}" r="4" fill="#eef1ff"/>`
      + `<circle cx="${(cx + arcR * Math.cos(arcMid)).toFixed(1)}" cy="${(cy - arcR * Math.sin(arcMid)).toFixed(1)}" r="2.4" fill="#8b7bff"/></svg>`;
  }
  function genAngle(rand) {
    let angs = null;
    for (let tries = 0; tries < 200 && !angs; tries++) {
      const set = new Set();
      while (set.size < 4) set.add(14 + Math.floor(rand() * 155));
      const sorted = [...set].sort((a, b) => a - b);
      if (sorted.every((v, i) => i === 0 || v - sorted[i - 1] >= 9)) angs = sorted;
    }
    // disp[pos] = rank (0 = smallest) of the angle shown at display position pos.
    const disp = shuffle([0, 1, 2, 3], rand);
    const letters = 'ABCD';
    const correct = [0, 1, 2, 3].sort((a, b) => disp[a] - disp[b]); // positions, smallest first
    const fmt = (ord) => ord.map((p) => letters[p]).join(' < ');
    const wrongs = new Set();
    const swap = (ord, i, j) => { const o = ord.slice(); [o[i], o[j]] = [o[j], o[i]]; return o; };
    wrongs.add(fmt(swap(correct, 0, 1)));
    wrongs.add(fmt(swap(correct, 2, 3)));
    wrongs.add(fmt(correct.slice().reverse()));
    wrongs.add(fmt(swap(correct, 1, 2)));
    wrongs.add(fmt(swap(correct, 0, 3)));
    wrongs.add(fmt(swap(correct, 1, 3)));
    const options = shuffle([fmt(correct), ...[...wrongs].filter((w) => w !== fmt(correct)).slice(0, 3)], rand);
    const figures = disp.map((rank, pos) => ({ label: letters[pos], svg: angleSvg(angs[rank], Math.floor(rand() * 360)) }));
    return {
      type: 'angle',
      prompt: 'Rank the angles from SMALLEST to LARGEST.',
      figures, options, answer: options.indexOf(fmt(correct)), svgOptions: false,
      explain: 'The angles measure about ' + correct.map((p) => angs[disp[p]] + '° (' + letters[p] + ')').join(', ')
        + ' — smallest to largest: ' + fmt(correct) + '. Strategy: compare each angle against a right angle (90°) first, then against 45° — never trust the length of the lines, only the opening.',
    };
  }

  // ---------- Hole Punching ----------
  // 4x4 sheet, 1-2 half folds, 1-2 punches in the folded state. The unfolded
  // pattern is computed by tracking every original cell through the folds.
  const FOLDS = {
    L2R: { label: 'the left half folds over to the right', apply: (st) => foldH(st, true) },
    R2L: { label: 'the right half folds over to the left', apply: (st) => foldH(st, false) },
    T2B: { label: 'the top half folds down', apply: (st) => foldV(st, true) },
    B2T: { label: 'the bottom half folds up', apply: (st) => foldV(st, false) },
  };
  function newStacks(w, h) {
    const st = [];
    for (let x = 0; x < w; x++) { st.push([]); for (let y = 0; y < h; y++) st[x].push([[x, y]]); }
    return { w, h, st };
  }
  function foldH(st, leftOver) {
    const nw = st.w / 2, out = { w: nw, h: st.h, st: [] };
    for (let x = 0; x < nw; x++) {
      out.st.push([]);
      for (let y = 0; y < st.h; y++) {
        const keep = leftOver ? st.st[st.w - 1 - x][y] : st.st[x][y];
        const move = leftOver ? st.st[x][y] : st.st[st.w - 1 - x][y];
        out.st[x].push(keep.concat(move));
      }
    }
    return out;
  }
  function foldV(st, topDown) {
    const nh = st.h / 2, out = { w: st.w, h: nh, st: [] };
    for (let x = 0; x < st.w; x++) {
      out.st.push([]);
      for (let y = 0; y < nh; y++) {
        const keep = topDown ? st.st[x][st.h - 1 - y] : st.st[x][y];
        const move = topDown ? st.st[x][y] : st.st[x][st.h - 1 - y];
        out.st[x].push(keep.concat(move));
      }
    }
    return out;
  }
  function simulatePunch(foldKeys, punches) {
    let st = newStacks(4, 4);
    for (const k of foldKeys) st = FOLDS[k].apply(st);
    const holes = new Set();
    for (const [px, py] of punches) for (const [ox, oy] of st.st[px][py]) holes.add(ox + ',' + oy);
    return holes;
  }
  function paperSvg(holes, size) {
    const cell = 26, pad = 6, W = cell * size + pad * 2;
    let cells = '';
    for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) {
      cells += `<rect x="${pad + x * cell}" y="${pad + y * cell}" width="${cell}" height="${cell}" fill="#e9e7de" stroke="#9aa0b5" stroke-width="1"/>`;
      if (holes.has(x + ',' + y)) cells += `<circle cx="${pad + x * cell + cell / 2}" cy="${pad + y * cell + cell / 2}" r="7" fill="#14172e"/>`;
    }
    return `<svg viewBox="0 0 ${W} ${W}" class="pat-svg" role="img" aria-label="paper">${cells}</svg>`;
  }
  function foldedSvg(st, punches) {
    const cell = 34, pad = 6, W = cell * st.w + pad * 2, H = cell * st.h + pad * 2;
    const punchSet = new Set(punches.map((p) => p.join(',')));
    let cells = '';
    for (let x = 0; x < st.w; x++) for (let y = 0; y < st.h; y++) {
      cells += `<rect x="${pad + x * cell}" y="${pad + y * cell}" width="${cell}" height="${cell}" fill="#cfd6ff" stroke="#7c8ac9" stroke-width="1"/>`;
      if (punchSet.has(x + ',' + y)) cells += `<circle cx="${pad + x * cell + cell / 2}" cy="${pad + y * cell + cell / 2}" r="9" fill="#e0245e" stroke="#fff" stroke-width="2"/>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" class="pat-svg" role="img" aria-label="folded paper">${cells}</svg>`;
  }
  function genHole(rand) {
    const twoFolds = rand() < 0.6;
    const first = rand() < 0.5 ? (rand() < 0.5 ? 'L2R' : 'R2L') : (rand() < 0.5 ? 'T2B' : 'B2T');
    const folds = [first];
    if (twoFolds) folds.push(first === 'L2R' || first === 'R2L' ? (rand() < 0.5 ? 'T2B' : 'B2T') : (rand() < 0.5 ? 'L2R' : 'R2L'));
    let st = newStacks(4, 4);
    for (const k of folds) st = FOLDS[k].apply(st);
    const cells = [];
    for (let x = 0; x < st.w; x++) for (let y = 0; y < st.h; y++) cells.push([x, y]);
    const punches = shuffle(cells, rand).slice(0, rand() < 0.45 && cells.length > 1 ? 2 : 1);
    const answer = simulatePunch(folds, punches);
    // Distractors: (a) only the first fold undone, (b) mirrored pattern,
    // (c) one hole dropped. All computed, all distinct from the answer.
    const key = (s) => [...s].sort().join('|');
    const opts = [answer];
    // Distractor: the pattern if only the FIRST fold had happened (punch
    // coords stay valid — the once-folded grid contains the final grid).
    const partialOk = folds.length > 1 ? simulatePunch(folds.slice(0, 1), punches) : null;
    const candidates = [];
    if (partialOk && key(partialOk) !== key(answer)) candidates.push(partialOk);
    const mirrored = new Set([...answer].map((k) => { const [x, y] = k.split(',').map(Number); return (3 - x) + ',' + y; }));
    if (key(mirrored) !== key(answer)) candidates.push(mirrored);
    const dropped = new Set(answer); dropped.delete([...answer][0]);
    if (dropped.size && key(dropped) !== key(answer)) candidates.push(dropped);
    for (const c of candidates) { if (opts.length < 4 && !opts.some((o) => key(o) === key(c))) opts.push(c); }
    let guard = 0;
    while (opts.length < 4 && guard++ < 50) {
      const extra = new Set(answer);
      extra.add(Math.floor(rand() * 4) + ',' + Math.floor(rand() * 4));
      if (!opts.some((o) => key(o) === key(extra))) opts.push(extra);
    }
    const shuffled = shuffle(opts.map((holes) => ({ holes })), rand);
    return {
      type: 'hole',
      prompt: 'A square sheet is folded (' + folds.map((f) => FOLDS[f].label).join('; then ') + '), and '
        + (punches.length > 1 ? punches.length + ' holes are' : 'a hole is') + ' punched through the folded paper (red). Which pattern shows the holes when the sheet is fully unfolded?',
      figures: [{ label: 'Folded + punched', svg: foldedSvg(st, punches) }],
      options: shuffled.map((o) => paperSvg(o.holes, 4)), svgOptions: true,
      answer: shuffled.findIndex((o) => key(o.holes) === key(answer)),
      explain: 'Work backwards: undo the LAST fold first — every punched hole mirrors across that fold line — then undo the first fold the same way. '
        + answer.size + ' holes appear in total. Holes on a fold line stay single; holes off it double with each fold they pass through.',
    };
  }

  // ---------- Cube Counting ----------
  // A stack of cubes is painted on all exposed faces (faces resting on the
  // table are NOT painted). Counts are computed from the voxel model.
  function cubeModel(rand) {
    for (let tries = 0; tries < 300; tries++) {
      const W = 3, D = 3, h = [];
      let total = 0;
      for (let x = 0; x < W; x++) { h.push([]); for (let y = 0; y < D; y++) { const v = Math.floor(rand() * 4); h[x].push(v); total += v; } }
      if (total < 7 || total > 15) continue;
      if (!h.some((col) => col.some((v) => v >= 2))) continue;
      const counts = {};
      const cubes = [];
      for (let x = 0; x < W; x++) for (let y = 0; y < D; y++) for (let z = 0; z < h[x][y]; z++) {
        let painted = 0;
        if (z === h[x][y] - 1) painted++; // top
        if (x + 1 >= W || z >= h[x + 1][y]) painted++;
        if (x - 1 < 0 || z >= h[x - 1][y]) painted++;
        if (y + 1 >= D || z >= h[x][y + 1]) painted++;
        if (y - 1 < 0 || z >= h[x][y - 1]) painted++;
        // bottom face: rests on the table (z=0) or on the cube below — never painted.
        counts[painted] = (counts[painted] || 0) + 1;
        cubes.push({ x, y, z });
      }
      if (counts[2] || counts[3]) return { h, W, D, counts, cubes, total };
    }
    return null;
  }
  function cubeSvg(model) {
    const ex = [23, 12], ey = [-23, 12], ez = [0, -25];
    const base = [170, 196];
    const P = (x, y, z) => [base[0] + x * ex[0] + y * ey[0] + z * ez[0], base[1] + x * ex[1] + y * ey[1] + z * ez[1]];
    const poly = (pts, fill) => `<polygon points="${pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="${fill}" stroke="#232a55" stroke-width="1"/>`;
    const add = (p, v) => [p[0] + v[0], p[1] + v[1]];
    let out = '';
    const sorted = model.cubes.slice().sort((a, b) => (a.x + a.y) - (b.x + b.y) || a.z - b.z);
    for (const c of sorted) {
      const p = P(c.x, c.y, c.z);
      const px = add(p, ex), py = add(p, ey), pz = add(p, ez);
      const pxy = add(px, ey), pxz = add(px, ez), pyz = add(py, ez), pxyz = add(pxy, ez);
      out += poly([py, pxy, pxyz, pyz], '#66739f');   // +y face (left)
      out += poly([px, pxy, pxyz, pxz], '#8fa0d8');  // +x face (right)
      out += poly([pz, pxz, pxyz, pyz], '#dfe5ff');  // top
    }
    return `<svg viewBox="0 0 340 240" class="pat-svg" role="img" aria-label="cube stack">${out}</svg>`;
  }
  function genCube(rand) {
    const model = cubeModel(rand);
    const targets = [3, 2, 1, 4].filter((n) => model.counts[n]);
    const n = targets[Math.floor(rand() * targets.length)];
    const correct = model.counts[n];
    const opts = new Set([correct]);
    for (const d of [1, -1, 2, -2, 3]) { if (opts.size >= 4) break; if (correct + d >= 0) opts.add(correct + d); }
    const options = shuffle([...opts], rand).map(String);
    return {
      type: 'cube',
      prompt: 'The solid below is built from ' + model.total + ' cubes and painted on every exposed face (faces resting on the table are NOT painted). How many cubes have exactly ' + n + ' faces painted?',
      figures: [{ label: 'The solid', svg: cubeSvg(model) }],
      options, answer: options.indexOf(String(correct)), svgOptions: false,
      explain: 'Count layer by layer. Top cubes in a column of height 1 get 5 painted faces only if isolated — check every side: a face is painted only when no neighbouring cube touches it, and bottom faces never count. '
        + 'In this solid the split is: ' + Object.keys(model.counts).sort().map((k) => model.counts[k] + ' cube(s) with ' + k).join(', ') + '.',
    };
  }

  const GENERATORS = { angle: genAngle, hole: genHole, cube: genCube };
  function generate(type, rand) { return GENERATORS[type](rand || Math.random); }

  const api = { generate, mulberry32, _gen: GENERATORS, _simulatePunch: simulatePunch, _cubeModel: cubeModel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PATGEN = api;

  // ---------- UI (browser only) ----------
  if (typeof window === 'undefined') return;
  const TYPES = [
    { id: 'angle', icon: '📐', name: 'Angle Ranking', free: true, blurb: 'Four angles, one correct order. The PAT\'s purest speed drill — learn to compare against 45° and 90° instead of eyeballing.' },
    { id: 'hole', icon: '🕳️', name: 'Hole Punching', free: false, blurb: 'Fold, punch, unfold. Every pattern is generated and solved by the fold math itself — unlimited fresh sheets.' },
    { id: 'cube', icon: '🧊', name: 'Cube Counting', free: false, blurb: 'Painted-cube counting on generated 3D stacks, rendered live. The bottom-face rule is baked into every answer.' },
  ];
  let PAT = null;
  const $v = () => document.getElementById('view-pat');
  // ME is a script-level `let` in app.js (not a window property) — read the
  // lexical global, never window.ME.
  const isPro = () => { try { return !!(typeof ME !== 'undefined' && ME && ME.is_pro); } catch (e) { return false; } };

  window.renderPat = function () {
    const v = $v();
    v.innerHTML = `
      <p class="muted"><a href="#/subject/${encodeURIComponent('DAT Prep')}">← DAT Prep</a></p>
      <h2 class="section-title" style="margin-top:8px">👁️ PAT Trainer</h2>
      <p class="muted" style="margin-bottom:16px">Unlimited, freshly generated Perceptual Ability drills — the same generator approach Booster and Crack DAT charge $49+/mo for, built into StudyClash. Angle Ranking is free; the full trainer is Pro.</p>
      <div class="cards">
        ${TYPES.map((t) => `
        <div class="card">
          <div class="icon">${t.icon}</div>
          <h3>${t.name} ${t.free ? '<span class="freepill">FREE</span>' : (isPro() ? '' : '<span class="lvlbadge">PRO</span>')}</h3>
          <p>${t.blurb}</p>
          ${t.free || isPro()
            ? `<button class="btn small" onclick="patStart('${t.id}','practice')">▶ Practice</button>
               <button class="btn small ghost" onclick="patStart('${t.id}','timed')">⏱️ Timed drill</button>`
            : `<button class="btn small" onclick="location.hash='#/account'">⭐ Unlock with Pro — $3.99/mo</button>`}
        </div>`).join('')}
      </div>
      <p class="muted" style="margin-top:14px">Practice = instant feedback, 10 questions. Timed drill = 15 questions at real PAT pace (40 seconds each), feedback at the end. Every question is generated on the spot — no two drills are ever the same.</p>`;
  };

  function patStopTimer() { if (PAT && PAT.timer) { clearInterval(PAT.timer); PAT.timer = null; } }

  window.patStart = function (type, mode) {
    const t = TYPES.find((x) => x.id === type);
    if (!t.free && !isPro()) { location.hash = '#/account'; return; }
    patStopTimer();
    PAT = { type, mode, total: mode === 'timed' ? 15 : 10, n: 0, score: 0, items: [], cur: null, answered: false, left: 0 };
    patNext();
  };

  function patNext() {
    if (PAT.n >= PAT.total) { patFinish(); return; }
    PAT.cur = generate(PAT.type, Math.random);
    PAT.answered = false;
    PAT.n++;
    const item = PAT.cur;
    const v = $v();
    v.innerHTML = `
      <div class="exam-top">
        <span>${TYPES.find((x) => x.id === PAT.type).icon} ${TYPES.find((x) => x.id === PAT.type).name} — ${PAT.mode === 'timed' ? '⏱️ Timed drill' : '▶ Practice'}</span>
        <span>Question ${PAT.n} / ${PAT.total}</span>
        ${PAT.mode === 'timed' ? '<span class="exam-timer" id="pat-timer">0:40</span>' : `<span>Score: ${PAT.score}</span>`}
      </div>
      <div class="card">
        <p style="font-weight:700;line-height:1.55;margin-bottom:14px">${escHtml(item.prompt)}</p>
        <div class="pat-figs">${item.figures.map((f) => `<figure class="pat-fig">${f.svg}<figcaption>${escHtml(f.label)}</figcaption></figure>`).join('')}</div>
        <div class="${item.svgOptions ? 'pat-opts-svg' : 'pat-opts'}">
          ${item.options.map((o, i) => item.svgOptions
            ? `<button class="pat-opt pat-opt-svg" id="pat-opt-${i}" onclick="patAnswer(${i})">${o}<span class="pat-opt-letter">${'ABCD'[i]}</span></button>`
            : `<button class="pat-opt" id="pat-opt-${i}" onclick="patAnswer(${i})"><b>${'ABCD'[i]}</b>&nbsp; ${escHtml(o)}</button>`).join('')}
        </div>
        <div id="pat-feedback"></div>
      </div>`;
    if (PAT.mode === 'timed') {
      PAT.left = 40;
      PAT.timer = setInterval(() => {
        PAT.left--;
        const el = document.getElementById('pat-timer');
        if (el) { el.textContent = '0:' + String(Math.max(0, PAT.left)).padStart(2, '0'); if (PAT.left <= 10) el.classList.add('low'); }
        if (PAT.left <= 0) patAnswer(-1);
      }, 1000);
    }
  }

  window.patAnswer = function (i) {
    if (!PAT || PAT.answered) return;
    PAT.answered = true;
    patStopTimer();
    const item = PAT.cur;
    const right = i === item.answer;
    if (right) PAT.score++;
    PAT.items.push({ item, picked: i, right });
    if (PAT.mode === 'timed') { patNext(); return; }
    document.querySelectorAll('.pat-opt').forEach((b, bi) => {
      b.disabled = true;
      if (bi === item.answer) b.classList.add('right');
      else if (bi === i) b.classList.add('wrong');
    });
    document.getElementById('pat-feedback').innerHTML = `
      <div class="toast show ${right ? 'ok' : 'err'}" style="margin-top:14px">${right ? '✅ Correct!' : '❌ Not quite — the correct answer is ' + 'ABCD'[item.answer] + '.'}</div>
      <p class="muted" style="margin-top:10px">${escHtml(item.explain)}</p>
      <button class="btn" style="margin-top:12px" onclick="patNext()">${PAT.n >= PAT.total ? 'See results →' : 'Next question →'}</button>`;
  };
  window.patNext = patNext;

  function patFinish() {
    patStopTimer();
    const pct = Math.round((PAT.score / PAT.total) * 100);
    const v = $v();
    v.innerHTML = `
      <h2 class="section-title" style="margin-top:8px">${PAT.score >= PAT.total * 0.8 ? '🏆' : '👁️'} ${TYPES.find((x) => x.id === PAT.type).name} — ${PAT.score}/${PAT.total}</h2>
      <p class="muted" style="margin-bottom:16px">${pct}% ${PAT.mode === 'timed' ? 'at real PAT pace (40s/question)' : 'in practice mode'}. ${pct >= 80 ? 'That is test-day speed territory — keep the streak going.' : 'PAT is pure reps: the patterns start to read themselves after a few hundred. Run it again — every question will be new.'}</p>
      <div class="ctarow" style="justify-content:flex-start;margin-bottom:22px">
        <button class="btn" onclick="patStart('${PAT.type}','${PAT.mode}')">↻ New drill</button>
        <button class="btn ghost" onclick="renderPat()">All PAT drills</button>
        <a class="btn ghost" href="#/exam">📝 Practice tests</a>
      </div>
      ${PAT.mode === 'timed' ? `<h3 style="margin-bottom:10px">Review</h3>` + PAT.items.map((r, i) => `
        <div class="card" style="margin-bottom:10px">
          <p style="font-weight:700;margin-bottom:8px">${i + 1}. ${r.right ? '✅' : '❌'} ${escHtml(r.item.prompt)}</p>
          <div class="pat-figs">${r.item.figures.map((f) => `<figure class="pat-fig">${f.svg}<figcaption>${escHtml(f.label)}</figcaption></figure>`).join('')}</div>
          <p class="muted">Correct answer: <b style="color:#bbf7d0">${'ABCD'[r.item.answer]}</b>${r.picked >= 0 ? ' · You picked: <b>' + 'ABCD'[r.picked] + '</b>' : ' · (time expired)'}<br>${escHtml(r.item.explain)}</p>
        </div>`).join('') : ''}`;
  }
})(typeof window !== 'undefined' ? window : globalThis);
