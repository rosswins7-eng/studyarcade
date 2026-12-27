// StudyClash Exam Mode — timed, Prometric-style practice tests for big-test
// subjects (DAT first). Every major DAT platform is built around these:
// section tests + full-length simulations with real section pacing, a
// navigator grid, mark-for-review, no feedback until you submit, and a score
// report with an estimated scaled score. Pools come from GET /api/exam/:subject
// (server gates non-free sections to Pro; the first section is the free taste).
// Loaded by index.html before app.js; renderExam is called from the router.
(function (root) {
  'use strict';
  const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const meUser = () => { try { return typeof ME !== 'undefined' ? ME : null; } catch (e) { return null; } };
  const apiFn = () => root.api;

  // Estimated scaled score (200-600, the ADA's modernized DAT scale) from a
  // raw fraction. A transparent practice estimate — NOT an official score and
  // not cohort-based like Bootcamp's predictor; the report says so.
  function examScaled(pct) {
    if (!isFinite(pct)) pct = 0;
    pct = Math.max(0, Math.min(1, pct));
    return Math.max(200, Math.min(600, Math.round((200 + 400 * Math.pow(pct, 1.12)) / 10) * 10));
  }
  root.examScaled = examScaled;

  function shuffleCopy(a) {
    const arr = a.slice();
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  }
  const sample = (pool, n) => shuffleCopy(pool).slice(0, Math.min(n, pool.length));

  // RC questions in the library embed "PASSAGE: ... QUESTION: ..." — split
  // them so the passage renders as a proper reading block.
  function qParts(q) {
    const t = String(q || '');
    if (t.startsWith('PASSAGE:')) {
      const i = t.indexOf(' QUESTION: ');
      if (i > 0) return { passage: t.slice(9, i).trim(), question: t.slice(i + 11).trim() };
    }
    return { passage: null, question: t };
  }

  // ---------- results storage ----------
  const LS_KEY = 'sc_exam_results_v1';
  function localResults(subject) {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]').filter((r) => r.subject === subject); }
    catch (e) { return []; }
  }
  async function loadResults(subject) {
    if (meUser()) {
      try { return await apiFn()('GET', '/api/exam/results?subject=' + encodeURIComponent(subject)); }
      catch (e) { return []; }
    }
    return localResults(subject);
  }
  async function saveResult(subject, mode, sections) {
    const total = sections.reduce((n, s) => n + s.total, 0);
    const correct = sections.reduce((n, s) => n + s.correct, 0);
    const scaled = total ? examScaled(correct / total) : 200;
    const rec = { subject, mode, total, correct, scaled, sections, created_at: new Date().toISOString() };
    if (meUser()) {
      try { return await apiFn()('POST', '/api/exam/results', rec); } catch (e) { return null; }
    }
    try {
      const all = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
      all.unshift(rec);
      localStorage.setItem(LS_KEY, JSON.stringify(all.slice(0, 100)));
    } catch (e) { /* storage full/blocked — the report still shows */ }
    return { ok: true, xp_earned: 0 };
  }

  // ---------- analytics ----------
  function analyticsHtml(results) {
    if (!results || !results.length) return '';
    const bySection = {};
    let fulls = 0;
    for (const r of results) {
      if (r.mode === 'full') fulls++;
      for (const s of (r.sections || [])) {
        const a = bySection[s.section] = bySection[s.section] || { attempts: 0, pctSum: 0, best: 0, last: null };
        a.attempts++;
        a.pctSum += s.total ? s.correct / s.total : 0;
        if (s.scaled && s.scaled > a.best) a.best = s.scaled;
        if (!a.last || (r.created_at || '') > a.last) a.last = r.created_at;
      }
    }
    const rows = Object.keys(bySection).sort().map((name) => {
      const a = bySection[name];
      const avg = Math.round((a.pctSum / a.attempts) * 100);
      return `<tr><td style="font-weight:700;color:#eef1ff">${escHtml(name)}</td><td>${a.attempts}</td>
        <td><div class="plan-bar" style="min-width:90px"><span style="width:${avg}%"></span></div></td>
        <td>${avg}%</td><td>${a.best || '—'}</td><td>${a.last ? escHtml(String(a.last).slice(0, 10)) : '—'}</td></tr>`;
    }).join('');
    return `
      <h2 class="section-title">📊 Your section analytics</h2>
      <p class="muted" style="margin:-6px 0 12px">From your saved practice tests${fulls ? ' — including ' + fulls + ' full-length run' + (fulls === 1 ? '' : 's') : ''}. Best = highest estimated scaled score (200–600) per section.</p>
      <div class="card" style="overflow-x:auto"><table class="lb"><tr><th>Section</th><th>Tries</th><th></th><th>Avg</th><th>Best est.</th><th>Last</th></tr>${rows}</table></div>`;
  }

  // ---------- exam home ----------
  let HOME = null; // { subject, data }
  function assembledCount(data, test) {
    if (test.counts) return test.from.reduce((n, s) => n + Math.min(test.counts[s] || 0, (data.pools[s] || []).length), 0);
    const poolSize = test.from.reduce((n, s) => n + (data.pools[s] || []).length, 0);
    return Math.min(test.count, poolSize);
  }
  function testAvailable(data, test) {
    return test.from.every((s) => (data.pools[s] || []).length > 0);
  }

  async function renderExam(subject) {
    subject = subject || 'DAT Prep';
    const v = document.getElementById('view-exam');
    v.innerHTML = '<p class="muted">Loading practice tests…</p>';
    let data;
    try { data = await apiFn()('GET', '/api/exam/' + encodeURIComponent(subject)); }
    catch (e) { v.innerHTML = '<p class="muted">No practice exams for this subject yet. <a href="#/subjects">Back to subjects</a></p>'; return; }
    HOME = { subject, data };
    const results = await loadResults(subject);
    const fullTests = data.fullOrder.map((n) => data.tests.find((t) => t.name === n)).filter(Boolean);
    const fullOk = fullTests.every((t) => testAvailable(data, t));
    const fullCount = fullTests.reduce((n, t) => n + assembledCount(data, t), 0);
    const fullMins = Math.round(fullTests.reduce((n, t) => n + assembledCount(data, t) * t.secondsPerQ, 0) / 60);
    v.innerHTML = `
      <p class="muted"><a href="#/subject/${encodeURIComponent(subject)}">← ${escHtml(subject)}</a></p>
      <h2 class="section-title" style="margin-top:8px">📝 ${escHtml(subject.replace(' Prep', ''))} Practice Tests</h2>
      <p class="muted" style="margin-bottom:16px">Real exam conditions: timed sections in test order, mark-for-review, a navigator grid, and no answers until you submit — then a full report with an estimated scaled score (200–600) and a review of every miss. Booster and Bootcamp charge $549+ for this. Here the ${escHtml(data.freeSection)} test is free; the rest is Pro at $3.99/mo.</p>
      <div class="card plan-banner">
        <div class="icon">🏁</div>
        <h3>Full-Length Simulation</h3>
        <p>${fullCount} questions · about ${fullMins} minutes · all sections back-to-back in real DAT order (sciences → PAT → reading → QR), with a breather screen between sections.${data.pools['Perceptual Ability'] && data.pools['Perceptual Ability'].length < 90 ? ' PAT and Reading use our full question banks (40 each — the real sections run 90 and 50), so treat this as a slightly shorter rehearsal.' : ''}</p>
        ${fullOk
          ? `<button class="btn" onclick="examStartFull()">▶ Start full-length</button>`
          : (data.isPro ? '<p class="muted">Full-length unavailable — question pools are incomplete.</p>'
            : `<button class="btn" onclick="location.hash='#/account'">⭐ Unlock with Pro — $3.99/mo</button>`)}
      </div>
      <h2 class="section-title">Section tests</h2>
      <div class="cards">
        ${data.tests.map((t) => {
          const ok = testAvailable(data, t);
          const n = assembledCount(data, t);
          const mins = Math.max(1, Math.round((n * t.secondsPerQ) / 60));
          const isFree = t.from.length === 1 && t.from[0] === data.freeSection;
          const short = t.counts ? false : n < t.count;
          return `<div class="card">
            <div class="icon">⏱️</div>
            <h3>${escHtml(t.name)} ${isFree ? '<span class="freepill">FREE</span>' : (data.isPro ? '' : '<span class="lvlbadge">PRO</span>')}</h3>
            <p>${n} questions · ${mins} minutes · real ${escHtml(subject.replace(' Prep', ''))} pacing${short ? ` (full bank — the real section has ${t.count})` : ''}.</p>
            ${ok ? `<button class="btn small" onclick="examStartSection('${escHtml(t.name)}')">▶ Start test</button>`
                 : `<button class="btn small" onclick="location.hash='#/account'">⭐ Unlock with Pro</button>`}
          </div>`;
        }).join('')}
      </div>
      <div id="exam-analytics">${analyticsHtml(results)}</div>
      <p class="muted" style="margin-top:16px">Estimated scaled scores are StudyClash practice estimates from your raw percentage — not official ADA scores. Use them to track YOUR trend, section by section.</p>`;
  }
  root.renderExam = renderExam;

  // ---------- engine ----------
  let EXAM = null; // { subject, data, queue:[testSpec], results:[], cur:{test, qs, idx, answers, marked, deadline, timer} }

  function assemble(data, test) {
    let qs = [];
    if (test.counts) {
      for (const s of test.from) qs = qs.concat(sample(data.pools[s] || [], test.counts[s] || 0).map((q) => ({ ...q, section: test.name })));
    } else {
      const pool = test.from.flatMap((s) => data.pools[s] || []);
      qs = sample(pool, test.count).map((q) => ({ ...q, section: test.name }));
    }
    return qs;
  }

  function startTest(test) {
    const qs = assemble(EXAM.data, test);
    EXAM.cur = {
      test, qs, idx: 0,
      answers: new Array(qs.length).fill(null),
      marked: new Set(),
      seconds: Math.round(qs.length * test.secondsPerQ),
      timer: null,
    };
    EXAM.cur.timer = setInterval(examTick, 500);
    renderQuestion();
  }
  function examTick() {
    if (!EXAM || !EXAM.cur) return;
    if (!location.hash.startsWith('#/exam')) { clearInterval(EXAM.cur.timer); EXAM = null; return; }
    EXAM.cur.seconds -= 0.5;
    const el = document.getElementById('exam-timer');
    if (el) {
      const s = Math.max(0, Math.ceil(EXAM.cur.seconds));
      el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      if (s <= 60) el.classList.add('low');
    }
    if (EXAM.cur.seconds <= 0) submitSection();
  }
  function stopTimer() { if (EXAM && EXAM.cur && EXAM.cur.timer) clearInterval(EXAM.cur.timer); }

  window.examStartSection = function (name) {
    const test = HOME.data.tests.find((t) => t.name === name);
    if (!test || !testAvailable(HOME.data, test)) return;
    EXAM = { subject: HOME.subject, data: HOME.data, queue: [], results: [], mode: 'section' };
    startTest(test);
  };
  window.examStartFull = function () {
    const queue = HOME.data.fullOrder.map((n) => HOME.data.tests.find((t) => t.name === n)).filter(Boolean);
    EXAM = { subject: HOME.subject, data: HOME.data, queue: queue.slice(1), results: [], mode: 'full' };
    startTest(queue[0]);
  };

  function renderQuestion() {
    const cur = EXAM.cur, q = cur.qs[cur.idx];
    const parts = qParts(q.q);
    const v = document.getElementById('view-exam');
    const s = Math.max(0, Math.ceil(cur.seconds));
    v.innerHTML = `
      <div class="exam-top">
        <span>${escHtml(cur.test.name)}${EXAM.mode === 'full' ? ' · Full-length' : ''}</span>
        <span>Question ${cur.idx + 1} of ${cur.qs.length}</span>
        <span class="exam-timer" id="exam-timer">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span>
      </div>
      <div class="exam-nav">${cur.qs.map((_, i) => `<button class="exam-dot${i === cur.idx ? ' cur' : ''}${cur.answers[i] != null ? ' done' : ''}${cur.marked.has(i) ? ' marked' : ''}" onclick="examGo(${i})">${i + 1}</button>`).join('')}</div>
      <div class="card">
        ${parts.passage ? `<div class="exam-passage">${escHtml(parts.passage)}</div>` : ''}
        <p style="font-weight:700;line-height:1.6;margin-bottom:14px">${escHtml(parts.question)}</p>
        <div class="exam-opts">
          ${q.options.map((o, i) => `<button class="exam-opt${cur.answers[cur.idx] === i ? ' sel' : ''}" onclick="examPick(${i})"><b>${'ABCD'[i]}</b>&nbsp; ${escHtml(o)}</button>`).join('')}
        </div>
        <div class="exam-actions">
          <button class="btn ghost small" onclick="examGo(${cur.idx - 1})" ${cur.idx === 0 ? 'disabled' : ''}>← Prev</button>
          <button class="btn ghost small" onclick="examToggleMark()">${cur.marked.has(cur.idx) ? '🚩 Marked' : '⚑ Mark for review'}</button>
          ${cur.idx < cur.qs.length - 1
            ? `<button class="btn small" onclick="examGo(${cur.idx + 1})">Next →</button>`
            : `<button class="btn small" onclick="examConfirmSubmit()">Submit section ✓</button>`}
        </div>
        <p class="muted" style="margin-top:10px">${cur.answers.filter((a) => a != null).length} answered · ${cur.marked.size} marked · the section auto-submits when the timer ends. No answers are shown until you submit — just like the real thing.</p>
      </div>`;
  }
  window.examPick = function (i) { EXAM.cur.answers[EXAM.cur.idx] = i; renderQuestion(); };
  window.examGo = function (i) { if (i >= 0 && i < EXAM.cur.qs.length) { EXAM.cur.idx = i; renderQuestion(); } };
  window.examToggleMark = function () {
    const m = EXAM.cur.marked;
    if (m.has(EXAM.cur.idx)) m.delete(EXAM.cur.idx); else m.add(EXAM.cur.idx);
    renderQuestion();
  };
  window.examConfirmSubmit = function () {
    const un = EXAM.cur.answers.filter((a) => a == null).length;
    if (un > 0 && !confirm('You still have ' + un + ' unanswered question' + (un === 1 ? '' : 's') + '. Submit anyway?')) return;
    submitSection();
  };

  function submitSection() {
    stopTimer();
    const cur = EXAM.cur;
    let correct = 0;
    cur.qs.forEach((q, i) => { if (cur.answers[i] === q.answer) correct++; });
    EXAM.results.push({ section: cur.test.name, total: cur.qs.length, correct, scaled: examScaled(cur.qs.length ? correct / cur.qs.length : 0), qs: cur.qs, answers: cur.answers });
    EXAM.cur = null;
    if (EXAM.queue && EXAM.queue.length) {
      const next = EXAM.queue.shift();
      const v = document.getElementById('view-exam');
      v.innerHTML = `
        <div class="card" style="text-align:center;padding:38px 22px">
          <div class="icon">☕</div>
          <h3>Section complete</h3>
          <p class="muted" style="margin:8px 0 16px">On the real DAT you get a scheduled break mid-exam. Take a breath — your score report comes at the very end, like test day.<br>Next up: <b style="color:#eef1ff">${escHtml(next.name)}</b> (${assembledCount(EXAM.data, next)} questions).</p>
          <button class="btn" onclick="examNextSection()">Continue →</button>
          <p class="muted" style="margin-top:12px"><a href="javascript:void(0)" onclick="examAbort()">End the simulation here</a> (finished sections are saved in the report)</p>
        </div>`;
      EXAM.pendingNext = next;
    } else {
      finishExam();
    }
  }
  window.examNextSection = function () { const t = EXAM.pendingNext; EXAM.pendingNext = null; startTest(t); };
  window.examAbort = function () { EXAM.queue = []; finishExam(); };

  async function finishExam() {
    const sections = EXAM.results.map((r) => ({ section: r.section, total: r.total, correct: r.correct, scaled: r.scaled }));
    const saved = await saveResult(EXAM.subject, EXAM.mode, sections);
    renderReport(sections, saved);
  }

  function renderReport(sections, saved) {
    const total = sections.reduce((n, s) => n + s.total, 0);
    const correct = sections.reduce((n, s) => n + s.correct, 0);
    const overall = examScaled(total ? correct / total : 0);
    // Per-module miss breakdown across everything just taken.
    const byModule = {};
    for (const r of EXAM.results) r.qs.forEach((q, i) => {
      const m = byModule[q.module] = byModule[q.module] || { total: 0, correct: 0 };
      m.total++;
      if (r.answers[i] === q.answer) m.correct++;
    });
    const weak = Object.entries(byModule).sort((a, b) => (a[1].correct / a[1].total) - (b[1].correct / b[1].total));
    const v = document.getElementById('view-exam');
    v.innerHTML = `
      <h2 class="section-title" style="margin-top:8px">🏁 Score report</h2>
      <div class="plan-progress">
        <div class="plan-progress-head"><span>Estimated scaled score</span><span style="font-size:1.5rem">${overall} <span class="muted" style="font-size:.85rem">/ 600</span></span></div>
        <p class="muted">${correct} of ${total} correct (${total ? Math.round((correct / total) * 100) : 0}%). This is a StudyClash practice estimate from your raw percentage — not an official ADA score. The ADA's own $100 practice test doesn't even give a scaled score; use this to track your trend.</p>
        ${saved && saved.xp_earned ? `<p class="muted" style="margin-top:6px">⭐ +${saved.xp_earned} XP${saved.leveled_up ? ' — level up! 🎉' : ''}</p>` : ''}
      </div>
      <div class="card" style="overflow-x:auto;margin-bottom:16px"><table class="lb">
        <tr><th>Section</th><th>Score</th><th>Raw</th><th>Est. scaled</th></tr>
        ${sections.map((s) => `<tr><td style="font-weight:700;color:#eef1ff">${escHtml(s.section)}</td><td>${s.total ? Math.round((s.correct / s.total) * 100) : 0}%</td><td>${s.correct}/${s.total}</td><td>${s.scaled}</td></tr>`).join('')}
      </table></div>
      <h3 style="margin-bottom:10px">🎯 Where the points went</h3>
      <div class="card" style="margin-bottom:16px">
        ${weak.map(([name, m]) => `<p style="margin:5px 0">${escHtml(name.replace(/^.*?: /, ''))} — <b>${m.correct}/${m.total}</b> <span class="muted">(${Math.round((m.correct / m.total) * 100)}%)</span> <a href="#/subject/${encodeURIComponent(EXAM.subject)}">drill it →</a></p>`).join('')}
      </div>
      <div class="ctarow" style="justify-content:flex-start;margin-bottom:20px">
        <button class="btn" onclick="renderExam('${escHtml(EXAM.subject)}')">↻ More practice tests</button>
        <a class="btn ghost" href="#/pat">👁️ PAT Trainer</a>
        <a class="btn ghost" href="#/plan/${encodeURIComponent(EXAM.subject)}">📅 My study plan</a>
      </div>
      <h3 style="margin-bottom:10px">Review every question</h3>
      ${EXAM.results.map((r) => `<h4 style="margin:14px 0 8px">${escHtml(r.section)}</h4>` + r.qs.map((q, i) => {
        const parts = qParts(q.q);
        const mine = r.answers[i];
        const right = mine === q.answer;
        return `<details class="card exam-review">
          <summary>${right ? '✅' : '❌'} Q${i + 1} — ${escHtml(parts.question.slice(0, 110))}${parts.question.length > 110 ? '…' : ''}</summary>
          ${parts.passage ? `<div class="exam-passage">${escHtml(parts.passage)}</div>` : ''}
          <p style="font-weight:700;line-height:1.6;margin:10px 0">${escHtml(parts.question)}</p>
          ${q.options.map((o, oi) => `<p class="exam-review-opt${oi === q.answer ? ' right' : ''}${oi === mine && !right ? ' mine-wrong' : ''}">${'ABCD'[oi]}. ${escHtml(o)}${oi === q.answer ? ' ✓' : ''}${oi === mine ? ' ← your answer' : ''}</p>`).join('')}
          <p class="muted" style="margin-top:8px">💡 ${escHtml(q.explain || '')}</p>
        </details>`;
      }).join('')).join('')}`;
    EXAM = null;
  }
})(typeof window !== 'undefined' ? window : globalThis);
