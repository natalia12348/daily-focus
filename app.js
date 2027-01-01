(function () {
  var PR = { 1: { n: "Urgent" }, 2: { n: "Important" }, 3: { n: "Medium" }, 4: { n: "Someday" } };
  var tasks = [];
  var focusId = null;
  var store = null, goalStore = null, goals = [], habitStore = null, habits = [], planStore = null, plans = [];
  var $ = function (id) { return document.getElementById(id); };
  var CHECK = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5l4 4 8-9"/></svg>';

  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function stageName(n) { return String(n).replace(/^\s*(?:etap|stage|phase)\s*\d+\s*[:.\-–]\s*/i, ""); }
  function tl(it) { return it.time ? it.time + (it.end ? "\u2013" + it.end : "") : ""; }
  function mins(t) { var p = t.split(":"); return +p[0] * 60 + +p[1]; }
  function dur(it) {
    if (!it.time || !it.end) return "";
    var d = mins(it.end) - mins(it.time);
    return d > 0 ? " (" + (d >= 60 ? Math.floor(d / 60) + "h" + (d % 60 ? " " + d % 60 + "min" : "") : d + "min") + ")" : "";
  }
  function endOk(tm, en) {
    if (!en) return "";
    if (!tm) { toast("Set a start time first"); return null; }
    if (mins(en) <= mins(tm)) { toast("The end time must be after the start"); return null; }
    return en;
  }
  function esc(s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML.replace(/"/g, "&quot;"); }
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------- storage: Supabase (per-user, synced) or this browser ---------- */
  function localStore(KEY) {
    var subs = [];
    function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
    function save(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} subs.forEach(function (f) { f(a); }); }
    return {
      local: true,
      subscribe: function (f) { subs.push(f); f(load()); },
      put: function (t) { var a = load().filter(function (x) { return x.id !== t.id; }); a.push(t); save(a); return Promise.resolve(); },
      remove: function (id) { save(load().filter(function (x) { return x.id !== id; })); return Promise.resolve(); }
    };
  }
  function write(p) { return p.catch(function (e) { toast("Could not save" + (e && e.code === "invalid_argument" ? " (no write permission)" : "")); }); }

  /* ---------- streak ---------- */
  function streak() {
    var days = {};
    tasks.forEach(function (t) { if (t.done && t.doneAt) days[dayKey(t.doneAt)] = 1; });
    var d = new Date(), n = 0;
    if (!days[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  /* ---------- render ---------- */
  function taskEl(t) {
    var li = document.createElement("li");
    li.className = "task" + (t.done ? " done" : "") + (t.id === focusId && !t.done ? " focus" : "");
    li.dataset.p = t.priority;
    var steps = (t.steps || []).map(function (s, i) {
      return '<li class="step' + (s.done ? " sdone" : "") + '"><button type="button" role="checkbox" aria-checked="' + !!s.done +
        '" aria-label="Step: ' + esc(s.t) + '" data-step="' + i + '">' + (s.done ? "✓" : "") + '</button><span>' + esc(s.t) + "</span></li>";
    }).join("");
    li.innerHTML =
      '<div class="line"><button type="button" class="chk" role="checkbox" aria-checked="' + !!t.done + '" aria-label="Check off: ' + esc(t.text) + '" data-act="toggle">' + CHECK + "</button>" +
      (t.time ? '<b class="ptime">' + esc(tl(t)) + "</b>" : "") +
      '<span class="txt">' + esc(t.text) + (t.time && t.end ? '<small class="dur">' + dur(t) + "</small>" : "") + '</span><span class="tag">' + PR[t.priority].n + "</span></div>" +
      (steps ? '<ul class="steps">' + steps + "</ul>" : "") +
      '<div class="tools">' +
      (!t.done ? '<button type="button" class="ai" data-act="split">✨ Break into steps</button>' : "") +
      (!t.done ? '<label class="tset">🕒 <input type="time" data-time value="' + esc(t.time || "") + '" aria-label="Start time for: ' + esc(t.text) + '"> \u2013 <input type="time" data-end value="' + esc(t.end || "") + '" aria-label="End time for: ' + esc(t.text) + '"></label>' : "") +
      '<button type="button" data-act="del">Delete</button></div>';
    li.dataset.id = t.id;
    return li;
  }

  function render() {
    var open = tasks.filter(function (t) { return !t.done; }).sort(function (a, b) { return a.priority - b.priority || (a.time ? (b.time ? (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) : -1) : (b.time ? 1 : 0)) || a.created - b.created; });
    var today = dayKey(Date.now());
    var doneAll = tasks.filter(function (t) { return t.done; }).sort(function (a, b) { return b.doneAt - a.doneAt; });
    var doneToday = doneAll.filter(function (t) { return t.doneAt && dayKey(t.doneAt) === today; }).length;
    var total = open.length + doneToday;

    var ol = $("openList"); ol.innerHTML = "";
    open.forEach(function (t) { ol.appendChild(taskEl(t)); });
    var dl = $("doneList"); dl.innerHTML = "";
    doneAll.slice(0, 30).forEach(function (t) { dl.appendChild(taskEl(t)); });

    $("openH").hidden = !open.length;
    $("empty").hidden = !!open.length;
    $("empty").innerHTML = doneToday && !open.length
      ? "<b>Everything done 🎉</b>Take a break. You earned it."
      : "<b>Calm and empty ✨</b>Add your first task above. Even a tiny one counts.";
    $("doneWrap").hidden = !doneAll.length;
    $("doneSum").textContent = "Done (" + doneAll.length + ")";
    $("pickBtn").hidden = open.length < 2 || !!(focusId && open.some(function (t) { return t.id === focusId; }));

    var pct = total ? Math.round(doneToday / total * 100) : 0;
    $("barFill").style.width = pct + "%";
    $("bar").setAttribute("aria-valuenow", pct);
    $("progText").textContent = total ? "Today: " + doneToday + " of " + total + " done (" + pct + "%)" : "Add your first task";

    mood(total, doneToday);

    var s = streak();
    $("streak").hidden = s < 1;
    $("streakN").textContent = s;
    $("streakL").textContent = s === 1 ? "day in a row" : "days in a row";

    var f = open.filter(function (t) { return t.id === focusId; })[0];
    var sw = $("spotWrap");
    if (f) {
      sw.innerHTML = '<div class="spot"><small>Do just this one now</small><p>' + esc(f.text) + '</p><div class="acts"><button type="button" data-spot="done">Done! ✓</button><button type="button" class="ghost" data-spot="again">Pick another</button><button type="button" class="ghost" data-spot="close">Close</button></div></div>';
    } else { sw.innerHTML = ""; focusId = null; }
  }

  /* ---------- mascot ---------- */
  var CHEERS = {
    start: ["YOU CAN DO IT!", "One tiny step is enough!", "Start small. I believe in you!", "YOU'VE GOT THIS!"],
    going: ["Look at you go!", "Keep going, you're on fire!", "YOU CAN DO IT!", "Nice! Next one?"],
    done: ["SO PROUD OF YOU!", "All done! Dance time!", "You did it! YOU CAN DO IT, and you DID!"]
  };
  var cheerKey = "", cheerIdx = 0;
  function mood(total, doneToday) {
    var key = total && doneToday >= total ? "done" : doneToday ? "going" : "start";
    if (key === cheerKey) return;
    cheerKey = key; cheerIdx = 0;
    $("bubble").textContent = CHEERS[key][0];
  }
  $("bear").addEventListener("click", function () {
    var list = CHEERS[cheerKey || "start"];
    cheerIdx = (cheerIdx + 1) % list.length;
    $("bubble").textContent = list[cheerIdx];
    burst($("bear"), true);
  });

  /* ---------- actions ---------- */
  function byId(id) { return tasks.filter(function (t) { return t.id === id; })[0]; }
  function newId() { return "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  $("addForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var v = $("newText").value.trim();
    if (!v) { $("newText").focus(); return; }
    var p = +document.querySelector("input[name=prio]:checked").value;
    var tm = $("newTime").value, en = $("newEnd").value;
    var m = v.match(/^([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*[-\u2013]\s*([01]?\d|2[0-3])[:.]([0-5]\d))?\s+(.+)$/);
    if (!tm && m) {
      tm = String(m[1]).padStart(2, "0") + ":" + m[2]; v = m[5].trim();
      if (m[3]) en = String(m[3]).padStart(2, "0") + ":" + m[4];
    }
    en = endOk(tm, en); if (en === null) return;
    write(store.put({ id: newId(), text: v, priority: p, done: false, created: Date.now(), steps: [], time: tm || "", end: en }));
    $("newText").value = ""; $("newTime").value = ""; $("newEnd").value = ""; $("newText").focus();
  });

  function toggle(t, origin) {
    var done = !t.done;
    var up = Object.assign({}, t, { done: done, doneAt: done ? Date.now() : null });
    if (done) { burst(origin); if (t.id === focusId) focusId = null; }
    write(store.put(up));
  }

  function pick(avoid) {
    var open = tasks.filter(function (t) { return !t.done; });
    if (!open.length) return;
    var top = Math.min.apply(null, open.map(function (t) { return t.priority; }));
    var pool = open.filter(function (t) { return t.priority === top && t.id !== avoid; });
    if (!pool.length) pool = open.filter(function (t) { return t.id !== avoid; });
    if (!pool.length) pool = open;
    focusId = pool[Math.floor(Math.random() * pool.length)].id;
    render();
    $("spotWrap").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  $("pickBtn").addEventListener("click", function () { pick(); });

  $("spotWrap").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var t = byId(focusId);
    if (b.dataset.spot === "done" && t) toggle(t, b);
    if (b.dataset.spot === "again") pick(focusId);
    if (b.dataset.spot === "close") { focusId = null; render(); }
  });

  function splitTask(t, btn) {
    Promise.resolve(ai).then(function (sample) {
      btn.disabled = true; btn.textContent = "Thinking…";
      var prompt = "Break this task into 3 to 6 very small, concrete steps in English, for someone who gets overwhelmed easily. The first step must take under 2 minutes. Each step starts with a verb and has at most 8 words. Task: \"" + t.text.replace(/"/g, "'") + "\". Reply with only a JSON array of strings, e.g. [\"step 1\",\"step 2\"].";
      return sample.json(prompt, { modelTier: "quick" }).then(function (arr) {
        var steps = (Array.isArray(arr) ? arr : (arr && arr.steps) || []).filter(function (s) { return typeof s === "string" && s.trim(); }).slice(0, 6).map(function (s) { return { t: s.trim(), done: false }; });
        if (!steps.length) throw new Error("empty");
        return write(store.put(Object.assign({}, byId(t.id) || t, { steps: steps })));
      });
    }).catch(function (e) {
      toast(e && e.code === "not_granted" ? "Add your Anthropic API key with the AI key button at the bottom" : "AI did not respond, please try again");
      render();
    });
  }

  function onList(e) {
    var li = e.target.closest(".task"); if (!li) return;
    var t = byId(li.dataset.id); if (!t) return;
    var step = e.target.closest("[data-step]");
    if (step) {
      var steps = t.steps.map(function (s) { return Object.assign({}, s); });
      var i = +step.dataset.step; steps[i].done = !steps[i].done;
      if (steps[i].done) burst(step, true);
      write(store.put(Object.assign({}, t, { steps: steps })));
      return;
    }
    var b = e.target.closest("[data-act]"); if (!b) return;
    if (b.dataset.act === "toggle") toggle(t, b);
    if (b.dataset.act === "del") write(store.remove(t.id));
    if (b.dataset.act === "split") splitTask(t, b);
  }
  $("openList").addEventListener("click", onList);
  $("openList").addEventListener("change", function (e) {
    var isT = e.target.matches("[data-time]"), isE = e.target.matches("[data-end]");
    if (!isT && !isE) return;
    var li = e.target.closest(".task"), t = li && byId(li.dataset.id); if (!t) return;
    var tm = isT ? e.target.value : t.time, en = isE ? e.target.value : t.end;
    if (isT && !tm) en = "";
    var ok = endOk(tm, en); if (ok === null) { render(); return; }
    write(store.put(Object.assign({}, t, { time: tm || "", end: ok })));
  });
  $("doneList").addEventListener("click", onList);

  /* ---------- confetti ---------- */
  var cv = $("fx"), cx = cv.getContext("2d"), parts = [], raf = 0;
  var COLORS = ["#e6338f", "#ff8ac2", "#f97316", "#8b5cf6", "#0ea5c6", "#facc15"];
  function size() { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; }
  addEventListener("resize", size); size();
  function burst(el, small) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var r = el.getBoundingClientRect(), x = (r.left + r.width / 2) * devicePixelRatio, y = (r.top + r.height / 2) * devicePixelRatio;
    var n = small ? 14 : 60;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = (small ? 3 : 7) * (0.4 + Math.random()) * devicePixelRatio;
      parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4 * devicePixelRatio, w: (4 + Math.random() * 6) * devicePixelRatio, c: COLORS[i % COLORS.length], r: Math.random() * 6, life: 70 + Math.random() * 30 });
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    cx.clearRect(0, 0, cv.width, cv.height);
    parts = parts.filter(function (p) { return p.life > 0; });
    parts.forEach(function (p) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.3 * devicePixelRatio; p.vx *= 0.99; p.r += 0.2; p.life--;
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.globalAlpha = Math.min(1, p.life / 25); cx.fillStyle = p.c;
      cx.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2); cx.restore();
    });
    raf = parts.length ? requestAnimationFrame(tick) : 0;
    if (!raf) cx.clearRect(0, 0, cv.width, cv.height);
  }

  /* ---------- goals ---------- */
  /* typed but not yet saved text must survive a re-render, e.g. when another device syncs */
  function fieldKey(el) {
    var f = el.closest("form");
    return [el.closest(".goal").dataset.id, f ? f.dataset.f + (f.dataset.s || "") : "", el.name].join("|");
  }
  function keepDrafts(box, draw) {
    var drafts = {}, focus = null;
    box.querySelectorAll("input, select, textarea").forEach(function (el) {
      var k = fieldKey(el);
      if (el.tagName !== "TEXTAREA" || el.value !== el.defaultValue) drafts[k] = el.value;
      if (el === document.activeElement) focus = { k: k, at: el.tagName === "SELECT" ? null : el.selectionStart };
    });
    draw();
    box.querySelectorAll("input, select, textarea").forEach(function (el) {
      var k = fieldKey(el);
      if (k in drafts) {
        el.value = drafts[k];
        if (el.tagName === "SELECT" && el.selectedIndex < 0) el.selectedIndex = 0;
        if (el.tagName === "TEXTAREA") queueAbout(el);
      }
      if (focus && focus.k === k) { el.focus({ preventScroll: true }); if (focus.at !== null) el.setSelectionRange(focus.at, focus.at); }
    });
    box.querySelectorAll('form[data-f="rem"]').forEach(syncRemForm);
  }
  function renderGoals() { keepDrafts($("goalList"), drawGoals); }
  function drawGoals() {
    var box = $("goalList"); box.innerHTML = "";
    goals.slice().sort(function (a, b) { return b.created - a.created; }).forEach(function (g) {
      var all = 0, done = 0;
      g.stages.forEach(function (st) { st.tasks.forEach(function (t) { all++; if (t.done) done++; }); });
      var pct = all ? Math.round(done / all * 100) : 0;
      var el = document.createElement("div"); el.className = "goal"; el.dataset.id = g.id;
      el.innerHTML = '<div class="goal-h"><h3>' + esc(g.title) + '</h3><button type="button" data-g="del">Delete goal</button></div>' +
        '<textarea class="about" name="about" rows="2" maxlength="1000" placeholder="Describe your goal: why you want it, how it will feel…" aria-label="Description of ' + esc(g.title) + '">\n' + esc(g.about || "") + "</textarea>" +
        (all ? '<div class="bar" role="progressbar" aria-valuenow="' + pct + '" aria-label="Goal progress"><i style="width:' + pct + '%"></i></div>' +
        '<small class="note" style="text-align:left">' + done + " of " + all + " tasks (" + pct + "%)</small>" : "") +
        remSection(g) +
        g.stages.map(function (st, si) {
          var d = st.tasks.filter(function (t) { return t.done; }).length;
          return '<div class="stage"><h4><span class="l">Stage ' + (si + 1) + ": " + esc(stageName(st.name)) + '</span><span class="cnt">' + d + "/" + st.tasks.length + '</span><button type="button" class="x" data-g="delstage" data-s="' + si + '" aria-label="Delete stage ' + esc(stageName(st.name)) + '">✕</button></h4>' +
            st.tasks.map(function (t, ti) {
              return '<div class="gt' + (t.done ? " gdone" : "") + '"><button type="button" class="gc" role="checkbox" aria-checked="' + !!t.done +
                '" aria-label="' + esc(t.t) + '" data-s="' + si + '" data-t="' + ti + '" data-g="chk">' + (t.done ? "✓" : "") + "</button><span>" + esc(t.t) + "</span>" +
                (t.done ? "" : '<button type="button" class="today" data-s="' + si + '" data-t="' + ti + '" data-g="today"' + (t.sent ? " disabled" : "") + ">" + (t.sent ? "Added ✓" : "+ To do") + "</button>") +
                '<button type="button" class="x" data-s="' + si + '" data-t="' + ti + '" data-g="deltask" aria-label="Delete task ' + esc(t.t) + '">✕</button></div>';
            }).join("") +
            '<form class="inl" data-f="task" data-s="' + si + '"><input type="text" maxlength="100" autocomplete="off" name="t" placeholder="+ your own task in this stage" aria-label="Own task in stage ' + esc(stageName(st.name)) + '"><button type="submit">Add</button></form></div>';
        }).join("") +
        '<form class="inl" data-f="stage"><input type="text" maxlength="60" autocomplete="off" name="t" placeholder="+ new stage" aria-label="New stage"><button type="submit">Add stage</button></form>';
      box.appendChild(el);
    });
    $("goalEmpty").hidden = !!goals.length;
  }

  /* ---------- goal habits: "5 new words, every day, in January"; ticked off in the Habits tab ---------- */
  function remWhen(r) {
    var p = (r.month || "").split("-");
    return (r.freq !== "week" ? "every day" : r.times > 1 ? r.times + " times a week" : "once a week" + (r.day >= 0 ? ", on " + FULL[r.day] : "")) + (r.month ? ", " + MONTHS[+p[1] - 1] + " " + p[0] : "");
  }
  /* due: still to do; done: ticked today; rest: nothing more to do until next week; later / over: outside its month */
  function remState(r) {
    var now = dayKey(Date.now()), month = now.slice(0, 7), done = r.done || {};
    if (r.month && r.month !== month) return month < r.month ? "later" : "over";
    if (done[now]) return "done";
    if (r.freq !== "week") return "due";
    return weekCount(r) >= (r.times || 1) || weekDates().indexOf(now) < r.day ? "rest" : "due";
  }
  function weekCount(r) { return weekDates().filter(function (k) { return (r.done || {})[k]; }).length; }
  function remCount(r) {
    var n = Object.keys(r.done || {}).length, p = (r.month || "").split("-");
    if (r.month && r.freq !== "week") return n + " of " + new Date(+p[0], +p[1], 0).getDate() + " days done";
    if (r.times > 1) return weekCount(r) + " of " + r.times + " done this week";
    return n ? "done " + n + (n === 1 ? " time" : " times") : "not done yet";
  }
  function remSection(g) {
    var now = new Date(), today = (now.getDay() + 6) % 7, months = "";
    for (var i = 0; i < 12; i++) {
      var d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      months += '<option value="' + dayKey(d.getTime()).slice(0, 7) + '">in ' + MONTHS[d.getMonth()] + " " + d.getFullYear() + "</option>";
    }
    return '<div class="stage"><h4><span class="l">My habits</span></h4>' +
      (g.rem || []).map(function (r) {
        var st = remState(r);
        return '<div class="gt' + (st === "over" ? " remover" : "") + '"><span>' + esc(r.t) + "<small>" + remWhen(r) + " · " + (st === "over" ? "finished, " : "") + remCount(r) + "</small></span>" +
          '<button type="button" class="x" data-g="delrem" data-r="' + esc(r.id) + '" aria-label="Delete habit ' + esc(r.t) + '">✕</button></div>';
      }).join("") +
      '<form class="inl remf" data-f="rem"><input type="text" name="t" maxlength="100" autocomplete="off" placeholder="+ e.g. learn 5 new words" aria-label="New habit for ' + esc(g.title) + '">' +
      '<select name="freq" aria-label="How often"><option value="day">Every day</option><option value="week">Once a week</option>' + [2, 3, 4, 5].map(function (n) { return '<option value="' + n + '">' + n + " times a week</option>"; }).join("") + "</select>" +
      '<select name="day" aria-label="Day of the week"><option value="-1">on any day</option>' + FULL.map(function (n, i) { return '<option value="' + i + '"' + (i === today ? " selected" : "") + ">on " + n + "</option>"; }).join("") + "</select>" +
      '<select name="month" aria-label="For how long"><option value="">with no end date</option>' + months + "</select>" +
      '<button type="submit">Add</button></form></div>';
  }
  function syncRemForm(f) { f.elements.day.hidden = f.elements.freq.value !== "week"; }

  /* the app may stay open overnight */
  document.addEventListener("visibilitychange", function () { if (!document.hidden) renderHabits(); });

  $("goalForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var v = $("goalText").value.trim();
    if (!v) { $("goalText").focus(); return; }
    $("goalText").value = "";
    write(goalStore.put({ id: newId(), title: v, about: "", rem: [], stages: [], created: Date.now() }));
    toast("Goal added. Describe it and plan it below");
  });

  /* the description saves itself while you type; the card is not redrawn, so nothing jumps */
  var quiet = false, aboutTimer = 0;
  function saveAbout(el) {
    clearTimeout(aboutTimer);
    var id = el.closest(".goal").dataset.id, g = goals.filter(function (x) { return x.id === id; })[0];
    if (!g || (g.about || "") === el.value) return;
    el.defaultValue = el.value;
    quiet = true;
    try { write(goalStore.put(Object.assign({}, g, { about: el.value }))); } finally { quiet = false; }
  }
  function queueAbout(el) {
    clearTimeout(aboutTimer);
    aboutTimer = setTimeout(function () { if (el.isConnected) saveAbout(el); }, 700);
  }
  $("goalList").addEventListener("input", function (e) { if (e.target.matches(".about")) queueAbout(e.target); });
  $("goalList").addEventListener("change", function (e) {
    if (e.target.matches(".about")) saveAbout(e.target);
    else if (e.target.name === "freq") syncRemForm(e.target.form);
  });

  $("goalList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-g]"); if (!b) return;
    var card = b.closest(".goal"); var g = goals.filter(function (x) { return x.id === card.dataset.id; })[0]; if (!g) return;
    if (b.dataset.g === "del") { write(goalStore.remove(g.id)); return; }
    var copy = JSON.parse(JSON.stringify(g)), st = copy.stages[+b.dataset.s], t = st && st.tasks[+b.dataset.t];
    if (b.dataset.g === "delrem") { copy.rem = copy.rem.filter(function (r) { return r.id !== b.dataset.r; }); write(goalStore.put(copy)); return; }
    if (b.dataset.g === "delstage") { copy.stages.splice(+b.dataset.s, 1); write(goalStore.put(copy)); return; }
    if (b.dataset.g === "deltask") { copy.stages[+b.dataset.s].tasks.splice(+b.dataset.t, 1); write(goalStore.put(copy)); return; }
    if (b.dataset.g === "chk") { t.done = !t.done; if (t.done) burst(b, true); }
    if (b.dataset.g === "today") {
      t.sent = true;
      write(store.put({ id: newId(), text: t.t, priority: 2, done: false, created: Date.now(), steps: [] }));
      toast("Added to your To do list");
    }
    write(goalStore.put(copy));
  });

  $("goalPasteToggle").addEventListener("click", function () {
    var box = $("pasteBox"); box.hidden = !box.hidden;
    $("goalPasteToggle").setAttribute("aria-expanded", !box.hidden);
    if (!box.hidden) $("pasteText").focus();
  });
  /* times: 0 means every day, 1 to 6 means that many times a week */
  function newRem(text, times, day, month) {
    return { id: newId(), t: text, freq: times ? "week" : "day", times: times || 1, day: times === 1 ? day : -1, month: month || "", done: {}, created: Date.now() };
  }
  /* how often a pasted line should happen, in English or Polish; -1 when it does not say */
  function timesIn(text) {
    var s = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u0142/g, "l");
    var WORDS = { dwa: 2, trzy: 3, cztery: 4, piec: 5, szesc: 6, two: 2, three: 3, four: 4, five: 5, six: 6 };
    var m = s.match(/(\d+|dwa|trzy|cztery|piec|szesc|two|three|four|five|six)\s*(?:x|razy|times)\s+(?:\S+\s+)?(?:w tygodniu|na tydzien|(?:a|per|every) week)/);
    if (m) { var n = WORDS[m[1]] || +m[1]; return n >= 7 ? 0 : Math.max(n, 1); }
    if (/twice (?:a|per|every) week/.test(s)) return 2;
    if (/raz (?:\S+ )?w tygodniu|raz na tydzien|co tydzien|once (?:a|per|every) week|every week|weekly/.test(s)) return 1;
    return /codzien|co dzien|kazdego dnia|dziennie|every ?day|each day|daily/.test(s) ? 0 : -1;
  }
  /* "goals" is true when the text is a list of goals: plain headings, each with a bulleted or numbered list under it */
  function parsePlan(text) {
    var BULLET = /^([-*•–▪◦]|\d+[.)]|\[ ?\])\s*/, stages = [], cur = null, goalList = true;
    var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    lines.forEach(function (line, i) {
      var marked = /^#+\s*/.test(line) || /^(stage|phase|etap|faza)\b/i.test(line) || /:\s*$/.test(line);
      var heading = !BULLET.test(line) && i + 1 < lines.length && BULLET.test(lines[i + 1]);
      if (marked || heading) {
        if (marked) goalList = false;
        var name = line.replace(/^#+\s*/, "").replace(/:\s*$/, "").replace(/^(stage|phase|etap|faza)\s*\d*\s*[:.)\-–]?\s*/i, "").trim() || line;
        cur = { name: name.slice(0, 60), tasks: [] }; stages.push(cur);
      } else {
        var t = line.replace(BULLET, "").trim(); if (!t) return;
        if (!cur) { cur = { name: "Plan", tasks: [] }; stages.push(cur); goalList = false; }
        cur.tasks.push({ t: t.slice(0, 100), done: false });
      }
    });
    return { stages: stages, goals: goalList };
  }
  $("pasteGo").addEventListener("click", function () {
    var plan = parsePlan($("pasteText").value), title = $("goalText").value.trim(), now = Date.now();
    if (!plan.stages.length) { toast("Paste a plan first"); $("pasteText").focus(); return; }
    var many = plan.goals && !title;
    if (many) plan.stages.forEach(function (st, i) {
      var rem = [], tasks = [];
      st.tasks.forEach(function (t) {
        var n = timesIn(t.t);
        if (n < 0) tasks.push(t); else rem.push(newRem(t.t, n, -1));
      });
      write(goalStore.put({ id: newId(), title: st.name, about: "", rem: rem, stages: tasks.length ? [{ name: "Plan", tasks: tasks }] : [], created: now - i }));
    });
    else write(goalStore.put({ id: newId(), title: title || "My plan", stages: plan.stages, created: now }));
    $("pasteText").value = ""; $("goalText").value = ""; $("pasteBox").hidden = true;
    $("goalPasteToggle").setAttribute("aria-expanded", "false");
    toast(many && plan.stages.length > 1 ? plan.stages.length + " goals added" : "Plan added");
  });

  $("goalList").addEventListener("submit", function (e) {
    var f = e.target.closest("form[data-f]"); if (!f) return;
    e.preventDefault();
    var v = f.querySelector("input").value.trim(); if (!v) return;
    var card = f.closest(".goal"); var g = goals.filter(function (x) { return x.id === card.dataset.id; })[0]; if (!g) return;
    var copy = JSON.parse(JSON.stringify(g));
    if (f.dataset.f === "rem") {
      var fq = f.elements.freq.value, r = newRem(v, fq === "day" ? 0 : +fq || 1, fq === "week" ? +f.elements.day.value : -1, f.elements.month.value);
      copy.rem = (copy.rem || []).concat(r);
      toast(remState(r) === "later" ? "Added. It will show up in Habits next month or later" : "Added. Tick it off in Habits");
    }
    else if (f.dataset.f === "stage") copy.stages.push({ name: v, tasks: [] });
    else copy.stages[+f.dataset.s].tasks.push({ t: v, done: false });
    f.reset();
    write(goalStore.put(copy));
  });

  /* ---------- habits ---------- */
  var FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var PRESETS = ["🇪🇸 Spanish", "🇬🇧 English", "💧 Drink water", "📖 Read", "🏃 Exercise", "🧘 Meditate"];
  $("chips").innerHTML = PRESETS.map(function (n) { return '<button type="button" data-preset="' + esc(n) + '">' + esc(n) + "</button>"; }).join("");

  function weekDates() {
    var d = new Date(); d.setHours(12, 0, 0, 0);
    var mon = (d.getDay() + 6) % 7; d.setDate(d.getDate() - mon);
    var out = [];
    for (var i = 0; i < 7; i++) { out.push(dayKey(d.getTime())); d.setDate(d.getDate() + 1); }
    return out;
  }
  function habitStreak(days) {
    var d = new Date(); d.setHours(12, 0, 0, 0);
    var n = 0;
    if (!days[dayKey(d.getTime())]) d.setDate(d.getDate() - 1);
    while (days[dayKey(d.getTime())]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  /* one list for the tab: own habits plus everything planned in My goals */
  function habitItems() {
    var daily = [], weekly = [];
    habits.slice().sort(function (a, b) { return a.created - b.created; }).forEach(function (h) {
      daily.push({ id: h.id, name: h.name, days: h.days || {}, start: dayKey(h.created || 0), own: true });
    });
    goals.slice().sort(function (a, b) { return b.created - a.created; }).forEach(function (g) {
      (g.rem || []).forEach(function (r) {
        var st = remState(r); if (st === "later" || st === "over") return;
        (r.freq === "week" ? weekly : daily).push({ id: r.id, goal: g.id, name: r.t, sub: g.title + " · " + remWhen(r), days: r.done || {}, start: dayKey(r.created || g.created || 0), month: r.month, times: r.freq === "week" ? r.times || 1 : 0, due: st === "due" });
      });
    });
    return { daily: daily, weekly: weekly };
  }
  /* days before a habit existed, or outside its month, are not missed days */
  function dayCounts(x, k) { return !!x.days[k] || (k >= x.start && (!x.month || k.slice(0, 7) === x.month)); }
  function weekOf(x, wk) {
    var n = wk.filter(function (k) { return x.days[k]; }).length;
    var target = x.times || wk.filter(function (k) { return dayCounts(x, k); }).length;
    return { n: n, target: target, full: target > 0 && n >= target };
  }
  function dayBars(x, wk, today) {
    return '<div class="wk">' + wk.map(function (k, i) {
      var on = !!x.days[k], miss = !on && !x.times && k < today && dayCounts(x, k);
      var say = FULL[i] + ": " + (on ? "done" : miss ? "missed" : k === today ? "not done yet" : k > today ? "still ahead" : "not done");
      return '<button type="button" class="wd' + (on ? " on" : miss ? " miss" : "") + (k === today ? " today" : "") + '" data-h="day" data-d="' + k + '" aria-pressed="' + on + '" aria-label="' + say + '" title="' + say + '"' +
        (k > today || (x.month && k.slice(0, 7) !== x.month) ? " disabled" : "") + "><i>" + (on ? "✓" : miss ? "✕" : "") + "</i><span>" + FULL[i].slice(0, 3) + "</span></button>";
    }).join("") + "</div>";
  }
  function habitCard(x, wk, today) {
    var w = weekOf(x, wk), done = !!x.days[today], st = habitStreak(x.days);
    var el = document.createElement("div"); el.className = "habit" + (w.full ? " full" : "") + (x.goal ? " fromgoal" : "");
    el.dataset.id = x.id; if (x.goal) el.dataset.goal = x.goal;
    var note = "";
    if (x.own) {
      var total = Object.keys(x.days).length, counts = [0, 0, 0, 0, 0, 0, 0];
      Object.keys(x.days).forEach(function (k) { var p = k.split("-"); counts[(new Date(+p[0], +p[1] - 1, +p[2]).getDay() + 6) % 7]++; });
      var best = Math.max.apply(null, counts);
      note = '<small class="note" style="text-align:left">' + total + " days done in total. Most often on: " + (best ? FULL[counts.indexOf(best)] : "no data yet") + ". Tap a bar to fix a past day.</small>";
    }
    el.innerHTML = '<div class="goal-h"><h3>' + esc(x.name) + (x.sub ? "<small>" + esc(x.sub) + "</small>" : "") + "</h3>" + (x.own ? '<button type="button" data-h="del">Delete</button>' : "") + "</div>" +
      (w.full && !done ? '<p class="okmsg">✓ Done for this week</p>' :
        '<button type="button" class="sw" role="switch" aria-checked="' + done + '" aria-label="Done today: ' + esc(x.name) + '" data-h="today"><span class="knob">' + (done ? "✓" : "→") + "</span>" + (!done ? "Slide to mark done today" : w.full ? "Done for this week!" : "Done today!") + "</button>") +
      '<div class="hmeta"><span><b>' + w.n + "</b> of " + w.target + (x.times ? "" : w.target === 1 ? " day" : " days") + " this week" + (w.full ? " 🎉" : "") + "</span>" +
      (x.times ? "" : "<span>🔥 <b>" + st + "</b> " + (st === 1 ? "day" : "days") + " in a row</span>") + "</div>" +
      dayBars(x, wk, today) + note;
    return el;
  }
  /* the chart on top: how many of the daily habits were done on each day of this week */
  function weekChart(daily, wk, today) {
    return '<h3>Your week</h3><div class="ov">' + wk.map(function (k, i) {
      var all = daily.filter(function (x) { return dayCounts(x, k); }), n = all.filter(function (x) { return x.days[k]; }).length, t = all.length;
      var ahead = k > today, full = t > 0 && n === t, miss = !n && t > 0 && k < today;
      var say = FULL[i] + ": " + (ahead ? "still ahead" : t ? n + " of " + t + " done" : "nothing planned");
      return '<div class="od' + (full ? " full" : miss ? " miss" : "") + (k === today ? " today" : "") + '" role="img" aria-label="' + say + '" title="' + say + '"><b>' + (ahead ? "" : t ? n + "/" + t : "–") + '</b><div class="plot"><i style="height:' + (ahead || !t ? 0 : Math.round(n / t * 100)) + '%">' + (full ? "✓" : "") + "</i></div><span>" + FULL[i].slice(0, 3) + "</span></div>";
    }).join("") + '</div><p class="legend"><span><i class="k1"></i>done</span><span><i class="k2">✓</i>everything done</span><span><i class="k3">✕</i>missed</span></p>';
  }
  function renderHabits() {
    var it = habitItems(), wk = weekDates(), today = dayKey(Date.now()), box = $("habitList"); box.innerHTML = "";
    function section(title, count, list) {
      if (!list.length) return;
      var h = document.createElement("h2"); h.className = "hsec"; h.innerHTML = title + "<span>" + count + "</span>"; box.appendChild(h);
      list.forEach(function (x) { box.appendChild(habitCard(x, wk, today)); });
    }
    if (it.daily.length) {
      var ov = document.createElement("section"); ov.className = "habit"; ov.innerHTML = weekChart(it.daily, wk, today); box.appendChild(ov);
    }
    var doneDaily = it.daily.filter(function (x) { return x.days[today]; }).length;
    section("Every day", doneDaily + " of " + it.daily.length + " done today", it.daily);
    section("This week", it.weekly.filter(function (x) { return weekOf(x, wk).full; }).length + " of " + it.weekly.length + " complete", it.weekly);
    $("habitEmpty").hidden = !!(it.daily.length || it.weekly.length);
    var left = it.daily.length - doneDaily + it.weekly.filter(function (x) { return x.due; }).length;
    $("habitLeft").hidden = !left; $("habitLeft").textContent = left;
    $("tabHabits").setAttribute("aria-label", left ? "Habits, " + left + " left to do" : "Habits");
  }
  function addHabit(name) {
    name = name.trim(); if (!name) return;
    write(habitStore.put({ id: newId(), name: name.slice(0, 40), days: {}, created: Date.now() }));
  }
  $("habitForm").addEventListener("submit", function (e) { e.preventDefault(); addHabit($("habitText").value); $("habitText").value = ""; });
  $("chips").addEventListener("click", function (e) { var b = e.target.closest("[data-preset]"); if (b) addHabit(b.dataset.preset); });
  $("habitList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-h]"); if (!b) return;
    var card = b.closest(".habit"), key = b.dataset.h === "today" ? dayKey(Date.now()) : b.dataset.d;
    function flip(days) { if (days[key]) delete days[key]; else { days[key] = 1; burst(b, true); } return days; }
    if (card.dataset.goal) {
      var g = goals.filter(function (x) { return x.id === card.dataset.goal; })[0]; if (!g) return;
      g = JSON.parse(JSON.stringify(g));
      g.rem.forEach(function (r) { if (r.id === card.dataset.id) r.done = flip(r.done || {}); });
      write(goalStore.put(g)); return;
    }
    var h = habits.filter(function (x) { return x.id === card.dataset.id; })[0]; if (!h) return;
    if (b.dataset.h === "del") { write(habitStore.remove(h.id)); return; }
    var copy = JSON.parse(JSON.stringify(h)); copy.days = flip(copy.days || {});
    write(habitStore.put(copy));
  });

  /* ---------- plan of the day ---------- */
  function planId() { return "plan-" + dayKey(Date.now()); }
  function todayPlan() {
    var id = planId();
    var p = plans.filter(function (x) { return x.id === id; })[0];
    return p ? JSON.parse(JSON.stringify(p)) : { id: id, items: [] };
  }
  function renderPlan() {
    var p = todayPlan(), ul = $("planList"); ul.innerHTML = "";
    p.items.forEach(function (it, i) {
      var li = document.createElement("li");
      li.className = "pitem" + (it.done ? " pdone" : ""); li.dataset.i = i;
      li.innerHTML = '<button type="button" class="gc" role="checkbox" aria-checked="' + !!it.done + '" aria-label="Done: ' + esc(it.t) + '" data-p="done">' + (it.done ? "\u2713" : "") + "</button>" +
        (it.time ? '<b class="ptime">' + esc(tl(it)) + "</b>" : "") + "<span>" + esc(it.t) + (it.end ? '<small class="dur">' + dur(it) + "</small>" : "") + "</span>" +
        '<button type="button" class="x" data-p="up" aria-label="Move up"' + (i === 0 ? " disabled" : "") + '>\u2191</button>' +
        '<button type="button" class="x" data-p="down" aria-label="Move down"' + (i === p.items.length - 1 ? " disabled" : "") + '>\u2193</button>' +
        '<button type="button" class="x" data-p="del" aria-label="Delete">\u2715</button>';
      ul.appendChild(li);
    });
    var done = p.items.filter(function (it) { return it.done; }).length;
    $("planEmpty").hidden = !!p.items.length;
    $("planProg").hidden = !p.items.length;
    $("planProg").textContent = done + " of " + p.items.length + " done" + (p.items.length && done === p.items.length ? " \uD83C\uDF89" : "");
    $("planClear").hidden = !p.items.length;
  }
  function savePlan(p) { write(planStore.put(p)); }
  function parsePlanLine(line) {
    line = line.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, "").trim();
    var m = line.match(/^(\d{1,2})[:.](\d{2})(?:\s*[-\u2013]\s*(\d{1,2})[:.](\d{2}))?\s*[-\u2013:]?\s*(.+)$/);
    if (m && +m[1] < 24 && +m[2] < 60) {
      var it = { t: m[5].trim().slice(0, 140), time: String(m[1]).padStart(2, "0") + ":" + m[2], end: "", done: false };
      if (m[3] && +m[3] < 24 && +m[4] < 60) {
        var en = String(m[3]).padStart(2, "0") + ":" + m[4];
        if (mins(en) > mins(it.time)) it.end = en;
      }
      return it;
    }
    return line ? { t: line.slice(0, 140), time: "", done: false } : null;
  }
  /* timed steps slot in by time; steps without a time stay where they are (at the end) */
  function addToPlan(p, it) {
    if (!it.time) { p.items.push(it); return; }
    var at = -1, last = -1;
    p.items.forEach(function (x, i) { if (x.time) { last = i; if (at < 0 && x.time > it.time) at = i; } });
    p.items.splice(at >= 0 ? at : last + 1, 0, it);
  }
  $("planForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var t = $("planText").value.trim(); if (!t) return;
    var it = parsePlanLine(t), tm = $("planTime").value, en = endOk(tm, $("planEnd").value);
    if (en === null) return;
    if (tm) it = { t: t.slice(0, 140), time: tm, end: en, done: false };
    var p = todayPlan(); addToPlan(p, it);
    $("planText").value = ""; $("planTime").value = ""; $("planEnd").value = ""; savePlan(p); $("planText").focus();
  });
  $("planPasteGo").addEventListener("click", function () {
    var items = $("planPaste").value.split(/\r?\n/).map(parsePlanLine).filter(Boolean);
    if (!items.length) return;
    var p = todayPlan(); items.forEach(function (it) { addToPlan(p, it); });
    $("planPaste").value = ""; $("planPasteBox").open = false; savePlan(p);
  });
  $("planClear").addEventListener("click", function () {
    if (!confirm("Clear the whole plan for today?")) return;
    var p = todayPlan(); p.items = []; savePlan(p);
  });
  $("planList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-p]"); if (!b) return;
    var i = +b.closest(".pitem").dataset.i, p = todayPlan(), it = p.items[i]; if (!it) return;
    if (b.dataset.p === "done") { it.done = !it.done; if (it.done) burst(b, true); }
    else if (b.dataset.p === "del") p.items.splice(i, 1);
    else { var j = b.dataset.p === "up" ? i - 1 : i + 1; if (j < 0 || j >= p.items.length) return; p.items[i] = p.items[j]; p.items[j] = it; }
    savePlan(p);
  });

  /* ---------- calendar: this week, next week or a whole month; one doc per month ---------- */
  var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var calView = "w0", monthOff = 0, selDate = "";
  function calDoc(mk) {
    var id = "cal-" + mk;
    var p = plans.filter(function (x) { return x.id === id; })[0];
    return p ? JSON.parse(JSON.stringify(p)) : { id: id, items: [] };
  }
  function saveCal(p) { write(planStore.put(p)); }
  function dateAt(base, add) { var d = new Date(base.getTime()); d.setDate(d.getDate() + add); return d; }
  function weekStart(off) {
    var d = new Date(); d.setHours(12, 0, 0, 0);
    return dateAt(d, -((d.getDay() + 6) % 7) + 7 * off);
  }
  /* finished days and old months are dropped, so the calendar only ever holds what is still ahead */
  function pruneCal() {
    if (!planStore) return;
    var today = dayKey(Date.now()), cur = today.slice(0, 7);
    plans.forEach(function (x) {
      if (x.id.indexOf("week-") === 0 || (x.id.indexOf("cal-") === 0 && x.id.slice(4) < cur)) write(planStore.remove(x.id));
    });
    var p = calDoc(cur), kept = p.items.filter(function (it) { return it.date >= today; });
    if (kept.length !== p.items.length) { p.items = kept; saveCal(p); }
  }
  function dayList(dk) {
    var mk = dk.slice(0, 7), items = calDoc(mk).items.map(function (it, i) { return { it: it, i: i }; }).filter(function (x) { return x.it.date === dk; });
    if (!items.length) return "";
    return '<ul class="wlist">' + items.map(function (x) {
      return '<li class="pitem' + (x.it.done ? " pdone" : "") + '" data-mk="' + mk + '" data-i="' + x.i + '">' +
        '<button type="button" class="gc" role="checkbox" aria-checked="' + !!x.it.done + '" aria-label="Done: ' + esc(x.it.t) + '" data-w="done">' + (x.it.done ? "✓" : "") + "</button>" +
        (x.it.time ? '<b class="ptime">' + esc(tl(x.it)) + "</b>" : "") + "<span>" + esc(x.it.t) + (x.it.end ? '<small class="dur">' + dur(x.it) + "</small>" : "") + "</span>" +
        '<button type="button" class="x" data-w="del" aria-label="Delete">✕</button></li>';
    }).join("") + "</ul>";
  }
  function dayCard(dk, title) {
    var today = dayKey(Date.now()), d = dk.split("-"), list = dayList(dk);
    var past = dk < today, sec = document.createElement("section");
    sec.className = "goal wday" + (past ? " wpast" : "") + (dk === today ? " wtoday" : "");
    sec.innerHTML = '<div class="goal-h"><h3>' + title + (dk === today ? " <em>today</em>" : "") + '</h3><small class="note">' + +d[2] + "." + d[1] + "</small></div>" +
      (list || '<small class="note" style="text-align:left">' + (past ? "Done and cleared" : "Nothing planned") + "</small>");
    return sec;
  }
  function renderMonth(box, today) {
    var first = new Date(); first.setHours(12, 0, 0, 0); first.setDate(1); first.setMonth(first.getMonth() + monthOff);
    var y = first.getFullYear(), m = first.getMonth(), mk = y + "-" + String(m + 1).padStart(2, "0");
    var lead = (first.getDay() + 6) % 7, count = new Date(y, m + 1, 0).getDate(), doc = calDoc(mk);
    var head = document.createElement("div"); head.className = "mhead";
    head.innerHTML = '<button type="button" data-m="-1" aria-label="Previous month"' + (monthOff === 0 ? " disabled" : "") + '>‹</button><b>' + MONTHS[m] + " " + y + '</b><button type="button" data-m="1" aria-label="Next month">›</button>';
    box.appendChild(head);
    var grid = document.createElement("div"); grid.className = "mgrid";
    var h = DAYS.map(function (n) { return "<small>" + n.slice(0, 3) + "</small>"; }).join("") + new Array(lead + 1).join("<i></i>");
    for (var d = 1; d <= count; d++) {
      var dk = mk + "-" + String(d).padStart(2, "0");
      var n = doc.items.filter(function (it) { return it.date === dk; }).length;
      h += '<button type="button" class="mcell' + (dk === today ? " mtoday" : "") + (dk === selDate ? " msel" : "") + '" data-d="' + dk + '"' + (dk < today ? " disabled" : "") + ' aria-label="' + d + " " + MONTHS[m] + (n ? ", " + n + " planned" : "") + '">' + d + (n ? "<u>" + n + "</u>" : "") + "</button>";
    }
    grid.innerHTML = h; box.appendChild(grid);
    if (selDate && selDate.slice(0, 7) === mk) {
      var s = selDate.split("-");
      box.appendChild(dayCard(selDate, DAYS[(new Date(+s[0], +s[1] - 1, +s[2]).getDay() + 6) % 7]));
    } else {
      var hint = document.createElement("p"); hint.className = "note"; hint.textContent = "Tap a day to see or add what is planned.";
      box.appendChild(hint);
    }
  }
  function renderWeek() {
    pruneCal();
    var today = dayKey(Date.now()), box = $("weekDays"); box.innerHTML = "";
    if (calView === "m") renderMonth(box, today);
    else {
      var start = weekStart(calView === "w1" ? 1 : 0);
      DAYS.forEach(function (name, d) { box.appendChild(dayCard(dayKey(dateAt(start, d).getTime()), name)); });
    }
    var di = $("weekDate"); di.min = today;
    if (!di.value || di.value < today) di.value = today;
    $("weekThis").setAttribute("aria-pressed", calView === "w0");
    $("weekNext").setAttribute("aria-pressed", calView === "w1");
    $("weekMonth").setAttribute("aria-pressed", calView === "m");
  }
  function weekCompare(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.time ? (b.time ? (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) : -1) : (b.time ? 1 : 0)); }
  $("weekForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var txt = $("weekText").value.trim(), dk = $("weekDate").value; if (!txt) return;
    if (!dk || dk < dayKey(Date.now())) { toast("Pick today or a later day"); return; }
    var wt = $("weekTime").value, we = endOk(wt, $("weekEnd").value);
    if (we === null) return;
    var p = calDoc(dk.slice(0, 7));
    p.items.push({ date: dk, t: txt.slice(0, 140), time: wt, end: we, done: false });
    p.items = p.items.map(function (it, i) { return { it: it, i: i }; }).sort(function (a, b) { return weekCompare(a.it, b.it) || a.i - b.i; }).map(function (x) { return x.it; });
    $("weekText").value = ""; $("weekTime").value = ""; $("weekEnd").value = ""; saveCal(p); $("weekText").focus();
  });
  $("weekDays").addEventListener("click", function (e) {
    var nav = e.target.closest("[data-m]");
    if (nav) { monthOff = Math.max(0, monthOff + +nav.dataset.m); selDate = ""; renderWeek(); return; }
    var cell = e.target.closest("[data-d]");
    if (cell) { selDate = cell.dataset.d; $("weekDate").value = selDate; renderWeek(); return; }
    var b = e.target.closest("[data-w]"); if (!b) return;
    var li = b.closest(".pitem"), p = calDoc(li.dataset.mk), i = +li.dataset.i, it = p.items[i]; if (!it) return;
    if (b.dataset.w === "done") { it.done = !it.done; if (it.done) burst(b, true); } else p.items.splice(i, 1);
    saveCal(p);
  });
  $("weekThis").addEventListener("click", function () { calView = "w0"; renderWeek(); });
  $("weekNext").addEventListener("click", function () { calView = "w1"; renderWeek(); });
  $("weekMonth").addEventListener("click", function () { calView = "m"; renderWeek(); });

  var TABS = { today: ["tabToday", "viewToday"], week: ["tabWeek", "viewWeek"], goals: ["tabGoals", "viewGoals"], habits: ["tabHabits", "viewHabits"], plan: ["tabPlan", "viewPlan"] };
  function showTab(name) {
    Object.keys(TABS).forEach(function (k) {
      $(TABS[k][1]).hidden = k !== name;
      $(TABS[k][0]).setAttribute("aria-selected", k === name);
    });
  }
  $("tabToday").addEventListener("click", function () { showTab("today"); });
  $("tabWeek").addEventListener("click", function () { showTab("week"); renderWeek(); });
  $("tabGoals").addEventListener("click", function () { showTab("goals"); });
  $("tabHabits").addEventListener("click", function () { showTab("habits"); });
  $("tabPlan").addEventListener("click", function () { showTab("plan"); });

  /* ---------- quote of the day ---------- */
  var QUOTES = [
    ["The journey of a thousand miles begins with a single step.", "Lao Tzu"],
    ["We are what we repeatedly do. Excellence, then, is not an act, but a habit.", "Will Durant"],
    ["What you do today can improve all your tomorrows.", "Ralph Marston"],
    ["Do what you can, with what you have, where you are.", "Theodore Roosevelt"],
    ["It does not matter how slowly you go as long as you do not stop.", "Confucius"],
    ["It is not that we have a short time to live, but that we waste a lot of it.", "Seneca"],
    ["Don't watch the clock; do what it does. Keep going.", "Sam Levenson"],
    ["A year from now you may wish you had started today.", "Karen Lamb"],
    ["Small deeds done are better than great deeds planned.", "Peter Marshall"],
    ["Energy and persistence conquer all things.", "Benjamin Franklin"],
    ["I learned that courage was not the absence of fear, but the triumph over it.", "Nelson Mandela"],
    ["Start where you are. Use what you have. Do what you can.", "Arthur Ashe"],
    ["The only way to do great work is to love what you do.", "Steve Jobs"],
    ["Success is the sum of small efforts, repeated day in and day out.", "Robert Collier"],
    ["Nothing will work unless you do.", "Maya Angelou"],
    ["He who has a why to live can bear almost any how.", "Friedrich Nietzsche"],
    ["You don't have to be great to start, but you have to start to be great.", "Zig Ziglar"],
    ["The expert in anything was once a beginner.", "Helen Hayes"],
    ["Fall seven times, stand up eight.", "Japanese proverb"],
    ["Done is better than perfect.", "Sheryl Sandberg"],
    ["Do the hard jobs first. The easy jobs will take care of themselves.", "Dale Carnegie"],
    ["Focus on being productive instead of busy.", "Tim Ferriss"],
    ["Little by little, one travels far.", "J. R. R. Tolkien"],
    ["The future depends on what you do today.", "Mahatma Gandhi"],
    ["Well done is better than well said.", "Benjamin Franklin"],
    ["Perfect is the enemy of good.", "Voltaire"],
    ["You miss 100% of the shots you don't take.", "Wayne Gretzky"],
    ["You can't use up creativity. The more you use, the more you have.", "Maya Angelou"],
    ["Whether you think you can, or you think you can't, you're right.", "Henry Ford"],
    ["What we think, we become.", "Buddha"]
  ];
  (function () {
    var n = new Date(), day = Math.floor((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(n.getFullYear(), 0, 0)) / 864e5);
    var q = QUOTES[day % QUOTES.length];
    $("quoteText").textContent = "\u201C" + q[0] + "\u201D";
    $("quoteBy").textContent = "\u2014 " + q[1];
  })();

  /* ---------- boot ---------- */
  var h = new Date().getHours();
  var greet = h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Hi" : "Good evening";
  $("hello").innerHTML = greet + "! What are we <em>doing</em> today?";
  $("date").textContent = new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });

  function start(s, gs, hs, ps) {
    store = s; goalStore = gs; habitStore = hs; planStore = ps;
    $("note").textContent = s.local ? "Tasks are saved only in this browser (no account)." : "Your tasks are private and synced to your account.";
    s.subscribe(function (list) { tasks = list; render(); });
    gs.subscribe(function (list) { goals = list; if (!quiet) { renderGoals(); renderHabits(); } });
    hs.subscribe(function (list) { habits = list; renderHabits(); });
    ps.subscribe(function (list) { plans = list; renderPlan(); renderWeek(); });
  }
  render(); renderGoals(); renderHabits(); renderPlan();

  function startLocal() {
    $("auth").hidden = true; $("app").hidden = false;
    start(localStore("dailyfocus-tasks"), localStore("dailyfocus-goals"), localStore("dailyfocus-habits"), localStore("dailyfocus-plans"));
  }

  /* each row belongs to one user; Postgres row-level security enforces it (see supabase/schema.sql) */
  function supaStore(client, table, uid) {
    var cache = [], subs = [], pending = 0;
    function emit() { subs.forEach(function (f) { f(cache.slice()); }); }
    function load() {
      return client.from(table).select("id,data").then(function (r) {
        if (r.error) { toast("Could not load your data"); return; }
        if (pending) return; // a save is in flight: this answer may be stale
        cache = r.data.map(function (row) { return Object.assign({}, row.data, { id: row.id }); });
        emit();
      });
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
    return {
      local: false,
      subscribe: function (f) { subs.push(f); f(cache.slice()); load(); },
      put: function (t) {
        var body = Object.assign({}, t); delete body.id;
        var i = cache.findIndex(function (x) { return x.id === t.id; });
        if (i >= 0) cache[i] = t; else cache.push(t);
        emit();
        pending++;
        return Promise.resolve(client.from(table).upsert({ user_id: uid, id: t.id, data: body }, { onConflict: "user_id,id" })).then(function (r) { if (r.error) throw r.error; }).catch(function (e) { pending--; load(); throw e; }).then(function () { pending--; });
      },
      remove: function (id) {
        cache = cache.filter(function (x) { return x.id !== id; }); emit();
        pending++;
        return Promise.resolve(client.from(table).delete().eq("id", id)).then(function (r) { if (r.error) throw r.error; }).catch(function (e) { pending--; load(); throw e; }).then(function () { pending--; });
      }
    };
  }

  /* ---------- AI: bring your own Anthropic key ---------- */
  var KEY_NAME = "dailyfocus-anthropic-key";
  function getKey() { try { return localStorage.getItem(KEY_NAME) || ""; } catch (e) { return ""; } }
  var ai = {
    json: function (prompt) {
      var key = getKey();
      if (!key) return Promise.reject({ code: "not_granted" });
      return fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
        body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 1500, messages: [{ role: "user", content: prompt }] })
      }).then(function (r) {
        return r.json().then(function (d) {
          if (!r.ok) throw { code: "ai_error" };
          var text = (d.content && d.content[0] && d.content[0].text) || "";
          var m = text.match(/[\[{][\s\S]*[\]}]/);
          if (!m) throw { code: "ai_error" };
          return JSON.parse(m[0]);
        });
      });
    }
  };
  $("keyBtn").addEventListener("click", function () { $("keyInput").value = getKey(); $("keyDlg").showModal(); });
  $("keyForm").addEventListener("submit", function (e) {
    if (e.submitter && e.submitter.value === "save") {
      try { localStorage.setItem(KEY_NAME, $("keyInput").value.trim()); toast("AI key saved"); } catch (err) { toast("Could not save the key"); }
    }
  });
  $("keyClear").addEventListener("click", function () {
    try { localStorage.removeItem(KEY_NAME); } catch (e) {}
    $("keyInput").value = ""; toast("AI key removed");
  });

  /* ---------- boot: sign-in with Supabase when configured ---------- */
  var cfg = window.DAILY_FOCUS_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) {
    startLocal();
  } else {
    var client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    var started = false;
    function showAuth() { $("app").hidden = true; $("auth").hidden = false; }
    function begin(session) {
      if (started) return; started = true;
      var uid = session.user.id;
      $("auth").hidden = true; $("app").hidden = false;
      $("who").textContent = session.user.email || "";
      $("outBtn").hidden = false;
      start(supaStore(client, "tasks", uid), supaStore(client, "goals", uid), supaStore(client, "habits", uid), supaStore(client, "plans", uid));
    }
    client.auth.getSession().then(function (r) { if (r.data.session) begin(r.data.session); else showAuth(); });
    client.auth.onAuthStateChange(function (ev, session) {
      if (ev === "SIGNED_IN" && session) begin(session);
      if (ev === "SIGNED_OUT") location.reload();
    });
    $("authForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = $("authBtn"); btn.disabled = true;
      client.auth.signInWithOtp({ email: $("authEmail").value.trim(), options: { emailRedirectTo: location.origin + location.pathname } }).then(function (r) {
        $("authMsg").textContent = r.error ? "Could not send the link: " + r.error.message : "Check your email for the sign-in link.";
        btn.disabled = false;
      });
    });
    $("authLocal").addEventListener("click", startLocal);
    $("outBtn").addEventListener("click", function () { client.auth.signOut(); });
  }
})();
