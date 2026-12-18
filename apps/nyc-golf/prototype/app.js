const STORAGE_KEY = "nyc-golf-record";
const REGIONS = [...new Set(COURSES.map(c => c.region))];

// record: { [courseId]: { played: bool, rounds: [{ date, score, notes }] } }
let record = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
const state = { status: "all", region: "all", search: "", sort: "rank", dir: 1, open: null };

const $ = id => document.getElementById(id);
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
const rec = id => record[id] || { played: false, rounds: [] };
const isPlayed = id => rec(id).played;
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const fmtDrive = m => m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
const dash = v => v == null ? "–" : v;

function update(id, fn) {
  const r = rec(id);
  fn(r);
  record[id] = r;
  save();
  render();
}

function recordSummary(id) {
  const { rounds } = rec(id);
  if (!rounds.length) return isPlayed(id) ? "Played" : "";
  const scores = rounds.map(r => r.score).filter(Number.isFinite);
  const parts = [`${rounds.length} rd${rounds.length > 1 ? "s" : ""}`];
  if (scores.length) parts.push(`best ${Math.min(...scores)}`);
  return parts.join(" · ");
}

function renderStats() {
  const played = COURSES.filter(c => isPlayed(c.id));
  const rounds = COURSES.reduce((n, c) => n + rec(c.id).rounds.length, 0);
  const unplayed = COURSES.filter(c => !isPlayed(c.id)).sort((a, b) => a.drive - b.drive);
  const next = unplayed[0];
  const topN = n => `${COURSES.filter(c => c.rank <= n && isPlayed(c.id)).length} / ${n}`;

  $("stats").innerHTML = `
    <div class="stat"><span class="label">Played</span>
      <span class="value">${played.length} / ${COURSES.length}</span>
      <div class="sub">${Math.round(played.length / COURSES.length * 100)}% of the list</div></div>
    <div class="stat"><span class="label">Top 10</span>
      <span class="value">${topN(10)}</span>
      <div class="sub">Top 25: ${topN(25)}</div></div>
    <div class="stat"><span class="label">Rounds logged</span>
      <span class="value">${rounds}</span></div>
    <div class="stat"><span class="label">Closest unplayed</span>
      <span class="value" style="font-size:16px">${next ? esc(next.name) : "All done ⛳"}</span>
      <div class="sub">${next ? `${esc(next.town)} · ${fmtDrive(next.drive)}` : ""}</div></div>`;
}

function renderFilters() {
  const chips = (el, options, key) => {
    $(el).innerHTML = options.map(([value, label]) =>
      `<button class="chip ${state[key] === value ? "active" : ""}" data-value="${esc(value)}">${esc(label)}</button>`).join("");
    $(el).querySelectorAll(".chip").forEach(b => b.onclick = () => { state[key] = b.dataset.value; render(); });
  };
  chips("status-filter", [["all", "All"], ["todo", "Still to play"], ["played", "Played"]], "status");
  chips("region-filter", [["all", "All"], ...REGIONS.map(r => {
    const all = COURSES.filter(c => c.region === r);
    return [r, `${r} (${all.filter(c => isPlayed(c.id)).length}/${all.length})`];
  })], "region");
}

function visibleCourses() {
  const q = state.search.toLowerCase();
  const key = c => state.sort === "record" ? rec(c.id).rounds.length + (isPlayed(c.id) ? 0.5 : 0) : c[state.sort];
  return COURSES
    .filter(c => state.status === "all" || (state.status === "played") === isPlayed(c.id))
    .filter(c => state.region === "all" || c.region === state.region)
    .filter(c => !q || `${c.name} ${c.town}`.toLowerCase().includes(q))
    .sort((a, b) => {
      const x = key(a), y = key(b);
      if (x == null || y == null) return (x == null) - (y == null) || a.rank - b.rank;
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * state.dir || a.rank - b.rank;
    });
}

function detailRow(c) {
  const { rounds } = rec(c.id);
  const list = rounds
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(r => `<li><span class="score">${Number.isFinite(r.score) ? r.score : "–"}</span>
      <span class="muted">${esc(r.date)}</span><span>${esc(r.notes || "")}</span>
      <button class="del" data-del="${r.i}" title="Delete round">✕</button></li>`).join("");
  const info = [
    ["Rankings", esc(c.lists)],
    ["Back tees", c.yards ? `${c.yards.toLocaleString()} yds · slope ${dash(c.slope)}` : "–"],
    ["Drive", `${fmtDrive(c.drive)} · ${c.miles} mi from Greenpoint (no traffic)`],
    ["Access", `${esc(c.access)} · ${c.holes} holes`],
    ...(c.note ? [["Note", esc(c.note)]] : []),
    ["Website", c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.url.replace(/^https?:\/\/(www\.)?/, ""))}</a>` : "–"],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  return `<tr class="detail"><td></td><td colspan="6">
    <dl class="info">${info}</dl>
    ${list ? `<ul class="rounds">${list}</ul>` : `<p class="muted small" style="margin-top:0">No rounds logged yet.</p>`}
    <form class="round-form">
      <input type="date" name="date" required value="${new Date().toLocaleDateString("en-CA")}">
      <input type="number" name="score" placeholder="Score" min="18" max="200">
      <input type="text" name="notes" placeholder="Notes (tees, who you played with…)">
      <button type="submit">Add round</button>
    </form></td></tr>`;
}

function renderTable() {
  const list = visibleCourses();
  $("count").textContent = `${list.length} of ${COURSES.length} courses`;
  document.querySelectorAll("th[data-sort]").forEach(th => {
    th.textContent = th.textContent.replace(/ [↑↓]$/, "") + (th.dataset.sort === state.sort ? (state.dir > 0 ? " ↑" : " ↓") : "");
  });

  $("rows").innerHTML = list.map(c => `
    <tr class="course" data-id="${c.id}">
      <td><button class="box ${isPlayed(c.id) ? "on" : ""}" title="Toggle played" aria-label="Toggle played"></button></td>
      <td class="rank">${c.rank}</td>
      <td><span class="name">${esc(c.name)}</span><span class="town">${esc(c.town)}</span></td>
      <td>${fmtDrive(c.drive)}</td>
      <td class="hide-sm">${c.yards ? c.yards.toLocaleString() : "–"}</td>
      <td class="hide-sm">${dash(c.slope)}</td>
      <td>${recordSummary(c.id)}</td>
    </tr>${state.open === c.id ? detailRow(c) : ""}`).join("");

  $("rows").querySelectorAll("tr.course").forEach(tr => {
    const id = tr.dataset.id;
    tr.querySelector(".box").onclick = () => update(id, r => { r.played = !r.played; });
    tr.querySelector(".name").onclick = () => { state.open = state.open === id ? null : id; render(); };
  });

  const detail = $("rows").querySelector("tr.detail");
  if (!detail) return;
  detail.querySelector("form").onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const score = parseInt(f.get("score"), 10);
    update(state.open, r => {
      r.rounds.push({ date: f.get("date"), score: Number.isFinite(score) ? score : null, notes: f.get("notes").trim() });
      r.played = true;
    });
  };
  detail.querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
    if (confirm("Delete this round?")) update(state.open, r => { r.rounds.splice(Number(b.dataset.del), 1); });
  });
}

function render() {
  renderStats();
  renderFilters();
  renderTable();
}

document.querySelectorAll("th[data-sort]").forEach(th => th.onclick = () => {
  state.dir = state.sort === th.dataset.sort ? -state.dir : 1;
  state.sort = th.dataset.sort;
  render();
});

$("search").oninput = e => { state.search = e.target.value; renderTable(); };

$("export").onclick = () => {
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "nyc-golf-record.json" });
  a.click();
  URL.revokeObjectURL(a.href);
};

$("import").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    record = JSON.parse(await file.text());
    save();
    render();
  } catch {
    alert("That file isn't valid JSON.");
  }
  e.target.value = "";
};

render();
