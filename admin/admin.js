/* TotalMant Admin – console for whoever runs the server. Plain JavaScript, no build step.
   Talks to /api on the admin server (its own port), logged in with the ADMIN_PASSWORD cookie. */
"use strict";

// ---------------------------------------------------------------- helpers
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// ---------------------------------------------------------------- language (it / en / no)
const LANGS = ["it", "en", "no"];
function pickLang() {
  let l = null;
  try { l = localStorage.getItem("tma_lang"); } catch { /* storage off */ }
  if (LANGS.includes(l)) return l;
  const nav = (navigator.language || "").toLowerCase();
  return nav.startsWith("it") ? "it" : /^(nb|nn|no)/.test(nav) ? "no" : "en";
}
let LANG = pickLang();
let LOCALE = ADMIN_I18N[LANG]._locale;
function T(key, ...a) {
  const v = ADMIN_I18N[LANG]?.[key] ?? ADMIN_I18N.en[key] ?? key;
  return typeof v === "function" ? v(...a) : v;
}
function setLang(l) {
  if (!LANGS.includes(l)) return;
  LANG = l; LOCALE = ADMIN_I18N[l]._locale;
  try { localStorage.setItem("tma_lang", l); } catch { /* storage off */ }
  document.documentElement.lang = l === "no" ? "nb" : l;
}
const langSwitch = () => `<div class="lang" role="group" aria-label="${esc(T("language"))}">${LANGS.map((l) =>
  `<button type="button" class="${l === LANG ? "on" : ""}" data-lang="${l}" title="${esc(ADMIN_I18N[l]._name)}">${l.toUpperCase()}</button>`).join("")}</div>`;
function wireLang(root, after) {
  $$("[data-lang]", root).forEach((b) => b.onclick = () => { setLang(b.dataset.lang); after(); });
}
// The server answers in English; known messages are translated here.
const SERVER_ERRORS = [
  [/^TotalMant Admin only answers/, () => T("err_network")],
  [/^Log in$/, () => T("err_login")],
  [/^Session expired/, () => T("err_expired")],
  [/^The admin password has changed/, () => T("err_pw_changed")],
  [/^Set ADMIN_PASSWORD/, () => T("err_not_set")],
  [/^Too many wrong passwords: wait (\d+)/, (m) => T("err_locked", m[1])],
  [/^Wrong password$/, () => T("err_wrong_pw")],
  [/^Family not found$/, () => T("err_no_family")],
  [/^Account not found$/, () => T("err_no_account")],
  [/^Invitation not found$/, () => T("err_no_invite")],
  [/^The code needs at least 4/, () => T("err_code_short")],
  [/^pg_dump is not installed/, () => T("err_no_pgdump")],
  [/^Backup failed: (.*)$/s, (m) => T("err_backup", m[1])],
  [/^Bad file name$/, () => T("err_bad_name")],
  [/^Backup not found$/, () => T("err_no_backup")],
  [/^Report not found$/, () => T("err_no_report")],
  [/^Write one e-mail address$/, () => T("err_one_email")],
  [/^Type not found$/, () => T("err_no_type")],
  [/^Template not found$/, () => T("err_no_template")],
  [/^The English name is required$/, () => T("err_en_name")],
  [/^The code may only use/, () => T("err_key")],
  [/^That code is already in use$/, () => T("err_key_used")],
  [/^Built-in entries can be hidden, not deleted$/, () => T("err_builtin_delete")],
  [/^Things of this type exist/, () => T("err_kind_used")],
  [/^This type still has templates/, () => T("err_kind_templates")],
  [/^Unknown type of thing$/, () => T("err_unknown_kind")],
  [/^A template needs at least one task$/, () => T("err_no_tasks")],
  [/^(Name|Component \d+|Task \d+): the English text is required$/, (m) => T("err_en_text", m[1].replace(/^Name$/, T("tpl_name")).replace(/^Component/, T("component")).replace(/^Task/, T("task")))],
  [/^Task (\d+): 'every' must be/, (m) => T("err_every", m[1])],
  [/^Task (\d+): the fixed date/, (m) => T("err_season", m[1])],
  [/^Task (\d+): the pause cannot cover every month$/, (m) => T("err_pause_all", m[1])],
  [/^Task (\d+): the pause (months|period)/, (m) => T("err_pause", m[1])],
  [/^(.+) is the only owner of (.+), which has other members/s, (m) => ADMIN_I18N[LANG].err_only_owner ? T("err_only_owner", m[1], m[2]) : m[0]],
];
function trError(msg) {
  for (const [re, f] of SERVER_ERRORS) { const m = re.exec(msg); if (m) return f(m); }
  return msg;
}
const n = (x) => (x ?? 0).toLocaleString(LOCALE);
const bytes = (b) => {
  if (b == null) return "–";
  const u = ["B", "kB", "MB", "GB", "TB"]; let i = 0; let v = b;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString(LOCALE, { maximumFractionDigits: i ? 1 : 0 })} ${u[i]}`;
};
const dt = (iso) => iso ? new Date(iso).toLocaleString(LOCALE, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "–";
const day = (iso) => iso ? new Date(iso).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" }) : "–";
function ago(iso) {
  if (!iso) return T("never");
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return T("just_now");
  if (s < 3600) return T("min_ago", Math.floor(s / 60));
  if (s < 86400) return T("h_ago", Math.floor(s / 3600));
  if (s < 86400 * 30) return T("d_ago", Math.floor(s / 86400));
  return day(iso);
}
function timeShort(iso) {
  const d = new Date(iso), today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
}

const svg = (p) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  dash: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  family: svg('<path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>'),
  invite: svg('<path d="M3 6h18v12H3z"/><path d="m3 7 9 6 9-6"/>'),
  mail: svg('<path d="M4 4h16v16H4z"/><path d="M4 9h16M9 4v5"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  backup: svg('<path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z"/><path d="M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'),
  db: svg('<path d="M3 5h18v14H3zM3 10h18M9 10v9"/>'),
  log: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  refresh: svg('<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>'),
  menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  send: svg('<path d="m4 12 16-8-6 16-2-7z"/>'),
  key: svg('<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>'),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  ext: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>'),
  lists: svg('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.6"/>'),
  feedback: svg('<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/>'),
  up: svg('<path d="m6 15 6-6 6 6"/>'),
  down: svg('<path d="m6 9 6 6 6-6"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
};

async function api(path, { method = "GET", body } = {}) {
  const opt = { method, headers: {}, credentials: "same-origin" };
  if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(`/api${path}`, opt); } catch { throw new Error(T("no_answer")); }
  if (res.status === 401 && path !== "/login") { state.authed = false; render(); throw new Error(T("login_again")); }
  const data = (res.headers.get("content-type") || "").includes("json") ? await res.json() : null;
  if (!res.ok) throw new Error(data?.detail && typeof data.detail === "string" ? trError(data.detail) : T("error_n", res.status));
  return data;
}

let toastTimer;
function toast(msg, err = false) {
  $(".toast")?.remove();
  const t = document.createElement("div");
  t.className = `toast${err ? " err" : ""}`; t.textContent = msg;
  document.body.append(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), err ? 6000 : 3000);
}
const fail = (e) => toast(e.message || String(e), true);

function modal(title, html, buttons = `<button class="btn" data-close>${esc(T("close"))}</button>`) {
  closeModal();
  const back = document.createElement("div");
  back.className = "back";
  back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header>${esc(title)}</header>
    <div class="c">${html}</div><footer>${buttons}</footer></div>`;
  back.addEventListener("click", (e) => { if (e.target === back || e.target.closest("[data-close]")) closeModal(); });
  document.body.append(back);
  return back;
}
const closeModal = () => $(".back")?.remove();
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

function confirmBox(title, text, okLabel, danger = true) {
  return new Promise((resolve) => {
    const b = modal(title, `<p style="margin:0">${text}</p>`,
      `<button class="btn" data-close>${esc(T("cancel"))}</button><button class="btn ${danger ? "danger" : "primary"}" data-ok>${esc(okLabel)}</button>`);
    $("[data-ok]", b).onclick = () => { closeModal(); resolve(true); };
    b.addEventListener("click", (e) => { if (e.target === b || e.target.closest("[data-close]")) resolve(false); });
  });
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(T("copied")); }
  catch { prompt(T("copy_prompt"), text); }
}

function linkModal(title, text, link) {
  const b = modal(title, `<p style="margin-top:0">${esc(text)}</p><input readonly value="${esc(link)}">`,
    `<button class="btn" data-close>${esc(T("close"))}</button><button class="btn primary" data-copy>${esc(T("copy_link"))}</button>`);
  $("[data-copy]", b).onclick = () => copy(link);
  $("input", b).onfocus = (e) => e.target.select();
}

// deltas: "↗ 6 %" like a report; bad=true when going up is bad (errors)
function delta(now, before, bad = false) {
  if (!before && !now) return `<span class="d same">–</span>`;
  if (!before) return `<span class="d up${bad ? " bad" : ""}">${esc(T("new_"))}</span>`;
  const p = Math.round(((now - before) / before) * 100);
  if (p === 0) return `<span class="d same">${esc(T("stable"))}</span>`;
  return `<span class="d ${p > 0 ? "up" : "down"}${bad ? " bad" : ""}">${p > 0 ? "↗" : "↘"} ${Math.abs(p)} %</span>`;
}
const kpi = (label, now, before, bad, fmt = n) =>
  `<div class="kpi"><span class="l">${esc(label)}</span><span class="v">${fmt(now)}</span>${before === null ? "<span></span>" : delta(now, before, bad)}</div>`;

const kindLabel = (k) => (ADMIN_I18N[LANG]?.[`kind_${k}`] ?? ADMIN_I18N.en[`kind_${k}`] ?? k);
const feed = (list, empty = T("nothing_yet")) => list.length
  ? `<ul class="feed">${list.map((e) => `<li><time title="${esc(dt(e.at))}">${esc(timeShort(e.at))}</time>
      <div><span class="k k-${esc(e.kind)}">${esc(kindLabel(e.kind))}</span>${esc(e.text)}
      ${e.group_name && e.group_id ? ` · <a href="#/families/${e.group_id}">${esc(e.group_name)}</a>` : ""}</div></li>`).join("")}</ul>`
  : `<div class="empty">${esc(empty)}</div>`;

// ---------------------------------------------------------------- state & router
const state = { authed: null, dash: null, timer: null, countdown: 60 };
const NAV = [
  ["#/", "nav_dash", "dash"], ["#/families", "nav_families", "family"], ["#/users", "nav_users", "users"],
  ["#/invitations", "nav_invites", "invite"], ["#/feedback", "nav_feedback", "feedback"], ["#/mail", "nav_mail", "mail"], ["#/lists", "nav_lists", "lists"], ["#/settings", "nav_settings", "settings"],
];
const NAV_SYS = [["#/backups", "nav_backups", "backup"], ["#/database", "nav_database", "db"], ["#/log", "nav_log", "log"], ["#/system", "nav_system", "info"]];
const TITLES = { "": "nav_dash", families: "nav_families", users: "nav_users", invitations: "nav_invites", feedback: "nav_feedback", mail: "nav_mail", lists: "nav_lists",
  settings: "nav_settings", backups: "nav_backups", database: "nav_database", log: "nav_log", system: "nav_system" };

async function render() {
  clearInterval(state.timer);
  if (state.authed === null) {
    try { await api("/dashboard"); state.authed = true; } catch { state.authed = false; }
  }
  if (!state.authed) return renderLogin();
  const [, route = "", id] = (location.hash || "#/").split("/");
  if (!$(".shell")) renderShell();
  $$(".nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === `#/${route}`));
  $(".top h1").textContent = TITLES[route] ? T(TITLES[route]) : "TotalMant Admin";
  $(".top .refresh").hidden = route !== "";
  $(".shell").classList.remove("open");
  const main = $("#page");
  main.innerHTML = `<div class="muted" style="padding:20px 0">${esc(T("loading"))}</div>`;
  try {
    $(".top .refresh").hidden = route !== "";
    const page = { "": pageDash, families: id ? (el) => pageFamily(el, Number(id)) : pageFamilies, users: pageUsers,
      lists: id ? (el) => pageTemplate(el, id) : pageLists,
      invitations: pageInvites, feedback: id ? (el) => pageReport(el, Number(id)) : pageFeedback, mail: pageMail, settings: pageSettings, backups: pageBackups, database: pageDatabase,
      log: pageLog, system: pageSystem }[route];
    if (!page) { location.hash = "#/"; return; }
    await page(main);
  } catch (e) { main.innerHTML = `<div class="panel"><div class="empty">${esc(e.message)}</div></div>`; }
}
let lastHash = location.hash;
window.addEventListener("hashchange", () => {
  // unsaved template: ask before leaving the editor
  if (state.dirty && !confirm(T("leave_unsaved"))) { history.replaceState(null, "", lastHash); return; }
  state.dirty = false; lastHash = location.hash;
  closeModal(); render(); window.scrollTo(0, 0);
});
window.addEventListener("beforeunload", (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });

function renderShell() {
  const link = ([h, l, i]) => `<a href="${h}">${I[i]}<span>${esc(T(l))}</span>${h === "#/invitations" ? `<span class="badge" id="badgeInv" hidden></span>` : h === "#/feedback" ? `<span class="badge" id="badgeFb" hidden></span>` : ""}</a>`;
  $("#app").innerHTML = `<div class="shell">
    <aside class="side"><div class="brand"><img src="icon.svg" alt=""><div>TotalMant Admin<small>${esc(T("subtitle"))}</small></div></div>
      <nav class="nav">${NAV.map(link).join("")}<h6>${esc(T("nav_system_head"))}</h6>${NAV_SYS.map(link).join("")}</nav>
      <div class="foot">${langSwitch()}<div id="ver"></div><button id="logout">${esc(T("log_out"))}</button></div></aside>
    <main class="main"><div class="top"><button class="iconbtn menu-btn" id="menu" aria-label="${esc(T("menu"))}">${I.menu}</button>
      <h1>${esc(T("nav_dash"))}</h1><span class="date">${esc(new Date().toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" }))}</span>
      <span class="grow"></span>
      <span class="refresh"><span id="countdown"></span><button class="iconbtn" id="reload" title="${esc(T("refresh"))}" aria-label="${esc(T("refresh"))}">${I.refresh}</button></span></div>
      <div id="page"></div></main></div>`;
  $("#logout").onclick = async () => { try { await api("/logout", { method: "POST" }); } catch { /* gone anyway */ } state.authed = false; render(); };
  $("#menu").onclick = () => $(".shell").classList.toggle("open");
  $("#reload").onclick = () => render();
  wireLang($(".side"), () => { $("#app").innerHTML = ""; render(); });
}

function renderLogin() {
  $("#app").innerHTML = `<div class="login"><form class="box" id="lf">
    <div class="brand"><img src="icon.svg" alt=""><div>TotalMant Admin<small>${esc(T("subtitle"))}</small></div></div>
    <p>${esc(T("login_lead"))}</p>
    <label class="field"><span>${esc(T("admin_password"))}</span><input type="password" name="pw" autocomplete="current-password" required autofocus></label>
    <button class="btn primary">${esc(T("enter"))}</button>
    <div class="note" id="note">${T("login_note")}</div>${langSwitch()}</form></div>`;
  wireLang($("#lf"), renderLogin);
  api("/status").then((s) => {
    if (!s.configured) $("#note").innerHTML = T("login_not_set");
  }).catch(() => {});
  $("#lf").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("/login", { method: "POST", body: { password: e.target.pw.value } }); state.authed = true; $("#app").innerHTML = ""; render(); }
    catch (err) { fail(err); e.target.pw.select(); }
  };
}

// ---------------------------------------------------------------- dashboard
async function pageDash(main) {
  const d = await api("/dashboard");
  const t = d.today, mo = d.month, tot = d.totals, sv = d.server;
  $("#ver").textContent = T("version_n", sv.version);
  const inv = $("#badgeInv"); if (inv) { inv.textContent = tot.open_invites; inv.hidden = !tot.open_invites; }
  feedbackBadge(tot.new_feedback);
  const monthName = new Date().toLocaleDateString(LOCALE, { month: "long" });
  const signup = { open: T("signup_open"), code: T("signup_code"), closed: T("signup_closed") }[sv.signup] || sv.signup;
  main.innerHTML = `<div class="grid2">
    <div class="stack">
      <section class="panel"><header><h2>${esc(T("today"))}</h2><span class="sub">${esc(T("vs_yesterday"))}</span></header>
        <div class="kpis">
          ${kpi(T("new_families"), t.families.now, t.families.before)}
          ${kpi(T("logins"), t.logins.now, t.logins.before)}
          ${kpi(T("new_users"), t.users.now, t.users.before)}
          ${kpi(T("tasks_done"), t.tasks_done.now, t.tasks_done.before)}
          ${kpi(T("mails_sent"), t.mails.now, t.mails.before)}
          ${kpi(T("mails_failed"), t.mail_errors.now, t.mail_errors.before, true)}
        </div></section>
      <section class="panel"><header><h2>${esc(T("go_to"))}</h2></header>
        <div class="tiles">
          <a class="tile" href="#/families">${I.family}${esc(T("families"))}</a><a class="tile" href="#/users">${I.users}${esc(T("users"))}</a>
          <a class="tile" href="#/invitations">${I.invite}${esc(T("tile_invites"))}</a><a class="tile" href="#/mail">${I.mail}${esc(T("nav_mail"))}</a>
          <a class="tile" href="#/backups">${I.backup}${esc(T("nav_backups"))}</a><a class="tile" href="#/database">${I.db}${esc(T("nav_database"))}</a>
          <a class="tile" href="#/settings">${I.settings}${esc(T("nav_settings"))}</a><a class="tile" href="#/log">${I.log}${esc(T("tile_log"))}</a>
        </div></section>
      <section class="panel"><header><h2>${esc(T("recent"))}</h2><span class="grow"></span><a class="small" href="#/log">${esc(T("whole_log"))}</a></header>
        ${feed(d.recent, T("recent_empty"))}</section>
    </div>
    <div class="stack">
      <section class="panel"><header><h2>${esc(T("so_far_in", monthName))}</h2><span class="sub">${esc(T("vs_last_month"))}</span></header>
        <div class="kpis one">
          ${kpi(T("active_families"), mo.active_families.now, mo.active_families.before)}
          ${kpi(T("new_families"), mo.new_families.now, mo.new_families.before)}
          ${kpi(T("new_users"), mo.new_users.now, mo.new_users.before)}
          ${kpi(T("tasks_done"), mo.tasks_done.now, mo.tasks_done.before)}
        </div></section>
      <section class="panel"><header><h2>${esc(T("totals"))}</h2></header>
        <div class="kpis one">
          ${kpi(T("families"), tot.families, null)}${kpi(T("users"), tot.users, null)}
          ${tot.blocked ? kpi(T("blocked_users"), tot.blocked, null) : ""}
          ${kpi(T("things_long"), tot.things, null)}${kpi(T("active_tasks"), tot.tasks, null)}
          ${kpi(T("open_invites"), tot.open_invites, null)}${kpi(T("fb_new_reports"), tot.new_feedback, null)}
          ${kpi(T("attachments_n", n(tot.files)), tot.files_size, null, false, bytes)}
        </div></section>
      <section class="panel"><header><h2>${esc(T("server"))}</h2></header>
        <div class="links">
          <a href="#/settings">${I.settings}${esc(T("signup_label"))} <b>&nbsp;${esc(signup)}</b></a>
          <a href="#/mail">${I.mail}${esc(T("smtp_label"))} <b>&nbsp;${esc(sv.mail ? T("smtp_on") : T("smtp_off"))}</b></a>
          <a href="#/backups">${I.backup}${esc(T("last_backup"))} <b>&nbsp;${esc(ago(sv.last_backup))}</b></a>
          <a href="#/log">${I.log}${esc(T("last_reminders"))} <b>&nbsp;${esc(ago(sv.last_reminders))}</b></a>
        </div></section>
      <section class="panel"><header><h2>${esc(T("quick"))}</h2></header>
        <div class="actions">
          <button class="btn primary" id="qBackup">${I.backup}${esc(T("backup_now"))}</button>
          <button class="btn" id="qMail">${I.send}${esc(T("test_mail"))}</button>
          <button class="btn" id="qCode">${I.key}${esc(T("new_code"))}</button>
        </div></section>
    </div></div>`;
  $("#qBackup").onclick = () => doBackup();
  $("#qMail").onclick = () => testMailDialog();
  $("#qCode").onclick = () => newCodeDialog();
  // refresh every minute, like a control room
  state.countdown = 60;
  const cd = $("#countdown");
  state.timer = setInterval(() => {
    state.countdown -= 1;
    if (cd) cd.textContent = T("refresh_in", state.countdown);
    if (state.countdown <= 0 && !$(".back")) render();
  }, 1000);
}

async function doBackup() {
  toast(T("backup_running"));
  try { const r = await api("/backups", { method: "POST" }); toast(T("backup_done", r.name, bytes(r.size))); render(); }
  catch (e) { fail(e); }
}

function testMailDialog() {
  const b = modal(T("test_mail"), `<label class="field"><span>${esc(T("send_to"))}</span><input type="email" id="to" placeholder="nome@esempio.no"></label>`,
    `<button class="btn" data-close>${esc(T("cancel"))}</button><button class="btn primary" data-ok>${esc(T("send"))}</button>`);
  $("#to", b).focus();
  $("[data-ok]", b).onclick = async () => {
    const to = $("#to", b).value.trim(); if (!to) return;
    try { const r = await api("/mail/test", { method: "POST", body: { to } }); closeModal(); r.ok ? toast(T("sent_to", to)) : fail(new Error(r.error)); }
    catch (e) { fail(e); }
  };
}

async function newCodeDialog() {
  try {
    const { code } = await api("/settings/new-code");
    const ok = await confirmBox(T("new_code"), T("new_code_text", esc(code)), T("activate_code"), false);
    if (!ok) return;
    await api("/settings/signup", { method: "PUT", body: { mode: "code", code } });
    copy(code);
    render();
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- families
function searchBox(main, placeholder, rows) {
  const input = $(".toolbar input", main);
  input.placeholder = placeholder;
  input.oninput = () => {
    const q = input.value.trim().toLowerCase();
    $$("tbody tr", main).forEach((tr, i) => { tr.hidden = q && !rows[i].toLowerCase().includes(q); });
  };
}

async function pageFamilies(main) {
  const list = await api("/families");
  main.innerHTML = `<div class="toolbar"><input type="search"><span class="muted small">${esc(T("n_families", n(list.length)))}</span></div>
    <section class="panel"><div class="tablewrap"><table class="t"><thead><tr><th>${esc(T("family"))}</th><th>${esc(T("owner"))}</th>
      <th class="num">${esc(T("members"))}</th><th class="num">${esc(T("things"))}</th><th class="num">${esc(T("tasks"))}</th><th>${esc(T("created"))}</th><th>${esc(T("last_activity"))}</th></tr></thead>
      <tbody>${list.map((f) => `<tr class="click" data-id="${f.id}"><td><b>${esc(f.name)}</b></td>
        <td>${f.owner ? `${esc(f.owner.name)}<div class="small muted">${esc(f.owner.email)}</div>` : `<span class="pill bad">${esc(T("no_owner"))}</span>`}</td>
        <td class="num">${f.members}</td><td class="num">${f.things}</td><td class="num">${f.tasks}</td>
        <td>${day(f.created_at)}</td><td>${esc(ago(f.last_activity))}</td></tr>`).join("")}</tbody></table></div>
      ${list.length ? "" : `<div class="empty">${esc(T("no_families"))}</div>`}</section>`;
  searchBox(main, T("search_families"), list.map((f) => `${f.name} ${f.owner?.name || ""} ${f.owner?.email || ""}`));
  $$("tr[data-id]", main).forEach((tr) => tr.onclick = () => { location.hash = `#/families/${tr.dataset.id}`; });
}

async function pageFamily(main, id) {
  const [f, lists] = await Promise.all([api(`/families/${id}`), state.lists ? Promise.resolve(state.lists) : api("/lists")]);
  state.lists = lists;
  const c = f.counts;
  const kindName = (k) => { const nm = lists.kinds.find((x) => x.key === k)?.name; return nm ? (nm[LANG] || nm.en) : k; };
  const kinds = Object.entries(c.things_by_kind).map(([k, v]) => `${v} ${esc(kindName(k))}`).join(", ");
  $(".top h1").textContent = f.name;
  main.innerHTML = `<a class="crumb" href="#/families">← ${esc(T("families"))}</a>
    <div class="headline"><h2>${esc(f.name)}</h2><span class="muted">${esc(T("created_on", day(f.created_at)))}</span><span class="grow" style="flex:1"></span>
      <button class="btn danger" id="del">${esc(T("delete_family"))}</button></div>
    <div class="grid2"><div class="stack">
      <section class="panel"><header><h2>${esc(T("members"))}</h2><span class="sub">${f.members.length}</span></header>
        <div class="tablewrap"><table class="t"><thead><tr><th>${esc(T("name"))}</th><th>${esc(T("role"))}</th><th>${esc(T("last_login"))}</th><th></th></tr></thead><tbody>
        ${f.members.map((u) => `<tr><td><b>${esc(u.name)}</b>${u.blocked ? ` <span class="pill blocked">${esc(T("blocked"))}</span>` : ""}
            <div class="small muted">${esc(u.email)}${u.other_families ? ` · ${esc(T("also_in", u.other_families))}` : ""}</div></td>
          <td><span class="pill ${u.role_key === "owner" ? "owner" : ""}">${esc(u.role)}</span></td>
          <td>${esc(ago(u.last_login))}</td><td class="act"><a href="#/users" data-find="${esc(u.email)}">${esc(T("user_link"))}</a></td></tr>`).join("")}
        </tbody></table></div></section>
      <section class="panel"><header><h2>${esc(T("family_events"))}</h2></header>${feed(f.events)}</section>
    </div><div class="stack">
      <section class="panel"><header><h2>${esc(T("content"))}</h2><span class="sub">${esc(T("numbers_only"))}</span></header>
        <div class="kpis one">${kpi(T("things"), c.things, null)}${kinds ? `<div class="kpi"><span class="l small muted">${kinds}</span><span></span><span></span></div>` : ""}
          ${kpi(T("active_tasks"), c.tasks, null)}${kpi(T("jobs_done"), c.done, null)}${kpi(T("vendors"), c.vendors, null)}
          ${kpi(T("attachments_n", n(c.files)), c.files_size, null, false, bytes)}</div></section>
      <section class="panel"><header><h2>${esc(T("roles"))}</h2></header><div class="kpis one">${f.roles.map((r) =>
        `<div class="kpi"><span class="l">${esc(r.name)}</span><span class="v">${esc(r.permissions == null ? T("everything") : T("n_permissions", r.permissions))}</span><span></span></div>`).join("")}</div></section>
      <section class="panel"><header><h2>${esc(T("open_invites"))}</h2></header>${f.invites.length ? `<div class="kpis one">${f.invites.map((i) =>
        `<div class="kpi"><span class="l">${esc(i.email)} <span class="pill">${esc(i.role)}</span></span><span class="small muted">${esc(T("expires", day(i.expires_at)))}</span><span></span></div>`).join("")}</div>`
        : `<div class="empty">${esc(T("none"))}</div>`}</section>
    </div></div>`;
  $$("[data-find]", main).forEach((a) => a.onclick = () => { state.findUser = a.dataset.find; });
  $("#del").onclick = async () => {
    const ok = await confirmBox(T("delete_family_q", f.name), T("delete_family_text", n(c.things), n(c.files)), T("delete_forever"));
    if (!ok) return;
    try {
      const r = await api(`/families/${id}`, { method: "DELETE" });
      toast(r.accounts_deleted.length ? T("family_deleted_n", r.accounts_deleted.length) : T("family_deleted"));
      location.hash = "#/families";
    } catch (e) { fail(e); }
  };
}

// ---------------------------------------------------------------- users
async function pageUsers(main) {
  const list = await api("/users");
  main.innerHTML = `<div class="toolbar"><input type="search"><span class="muted small">${esc(T("n_users", n(list.length)))}</span></div>
    <section class="panel"><div class="tablewrap"><table class="t"><thead><tr><th>${esc(T("user"))}</th><th>${esc(T("families_roles"))}</th>
      <th>${esc(T("registered"))}</th><th>${esc(T("last_login"))}</th><th></th></tr></thead>
      <tbody>${list.map((u) => `<tr><td><b>${esc(u.name)}</b>${u.blocked ? ` <span class="pill blocked">${esc(T("blocked"))}</span>` : ""}${u.is_admin ? ` <span class="pill warn" title="${esc(T("old_admin"))}">admin</span>` : ""}
          <div class="small muted">${esc(u.email)}</div></td>
        <td>${u.families.map((f) => `<a class="pill ${f.role_key === "owner" ? "owner" : ""}" href="#/families/${f.id}">${esc(f.name)} · ${esc(f.role)}</a>`).join("") || `<span class="pill bad">${esc(T("no_family"))}</span>`}</td>
        <td>${day(u.created_at)}</td><td>${esc(ago(u.last_login))}</td>
        <td class="act"><button class="btn small" data-reset="${u.id}" title="${esc(T("reset_title"))}">${I.key}${esc(T("reset_btn"))}</button>
          <button class="btn small" data-block="${u.id}">${esc(u.blocked ? T("unblock") : T("block"))}</button>
          <button class="btn small danger" data-del="${u.id}">${esc(T("delete"))}</button></td></tr>`).join("")}</tbody></table></div></section>`;
  searchBox(main, T("search_users"), list.map((u) => `${u.name} ${u.email} ${u.families.map((f) => f.name).join(" ")}`));
  if (state.findUser) { const i = $(".toolbar input", main); i.value = state.findUser; i.oninput(); state.findUser = null; }
  const byId = (b, k) => list.find((u) => u.id === Number(b.dataset[k]));
  $$("[data-reset]", main).forEach((b) => b.onclick = async () => {
    const u = byId(b, "reset");
    try { const r = await api(`/users/${u.id}/reset-link`, { method: "POST" });
      linkModal(T("reset_for", u.name), T("reset_text", u.email, r.hours), r.link);
    } catch (e) { fail(e); }
  });
  $$("[data-block]", main).forEach((b) => b.onclick = async () => {
    const u = byId(b, "block");
    if (!u.blocked && !(await confirmBox(T("block_q", u.name), T("block_text"), T("block")))) return;
    try { await api(`/users/${u.id}/block`, { method: "POST", body: { blocked: !u.blocked } }); toast(u.blocked ? T("unblocked") : T("blocked_done")); render(); }
    catch (e) { fail(e); }
  });
  $$("[data-del]", main).forEach((b) => b.onclick = async () => {
    const u = byId(b, "del");
    const lonely = u.families.filter((f) => f.role_key === "owner");
    const ok = await confirmBox(T("delete_user_q", u.name),
      T("delete_user_text", esc(u.email), lonely.map((f) => esc(f.name)).join(", ")), T("delete_forever"));
    if (!ok) return;
    try { const r = await api(`/users/${u.id}`, { method: "DELETE" }); toast(r.families_deleted.length ? T("user_deleted_with", r.families_deleted.join(", ")) : T("user_deleted")); render(); }
    catch (e) { fail(e); }
  });
}

// ---------------------------------------------------------------- invitations
async function pageInvites(main) {
  const d = await api("/invitations");
  const lbl = { open: T("inv_open"), accepted: T("inv_accepted"), expired: T("inv_expired") };
  const open = d.invitations.filter((i) => i.status === "open");
  main.innerHTML = `<div class="grid2"><section class="panel"><header><h2>${esc(T("invitations"))}</h2><span class="sub">${esc(T("n_open", open.length))}</span></header>
      ${d.invitations.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>${esc(T("email"))}</th><th>${esc(T("family"))}</th><th>${esc(T("status"))}</th><th>${esc(T("sent"))}</th><th></th></tr></thead><tbody>
      ${d.invitations.map((i) => `<tr><td><b>${esc(i.email)}</b><div class="small muted">${esc(i.role)}${i.invited_by ? ` · ${esc(T("by", i.invited_by))}` : ""}</div></td>
        <td><a href="#/families/${i.group_id}">${esc(i.family)}</a></td>
        <td><span class="pill ${i.status}">${lbl[i.status]}</span><div class="small muted">${i.status === "open" ? esc(T("expires", day(i.expires_at))) : i.accepted_at ? day(i.accepted_at) : ""}</div></td>
        <td>${day(i.created_at)}</td>
        <td class="act">${i.status === "open" ? `<button class="btn small danger" data-cancel="${i.id}">${esc(T("cancel"))}</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>` : `<div class="empty">${esc(T("no_invites"))}</div>`}</section>
    <section class="panel"><header><h2>${esc(T("signups"))}</h2><span class="sub">${esc(T("new_families_sub"))}</span></header>${feed(d.signups, T("no_signups"))}</section></div>`;
  $$("[data-cancel]", main).forEach((b) => b.onclick = async () => {
    if (!(await confirmBox(T("cancel_invite_q"), T("cancel_invite_text"), T("cancel_invite")))) return;
    try { await api(`/invitations/${b.dataset.cancel}`, { method: "DELETE" }); render(); } catch (e) { fail(e); }
  });
}

// ---------------------------------------------------------------- feedback from the app
const FB_STATUS = ["new", "in_progress", "solved"];
const FB_PILL = { new: "warn", in_progress: "", solved: "ok" };
function feedbackBadge(count) { const b = $("#badgeFb"); if (b) { b.textContent = count; b.hidden = !count; } }
// "Android, Chrome" out of the browser's long description
function shortDevice(d) {
  const os = /iPhone|iPad/.exec(d)?.[0] || (/Android/.test(d) ? "Android" : /Windows/.test(d) ? "Windows" : /Mac OS/.test(d) ? "Mac" : /Linux/.test(d) ? "Linux" : "");
  const br = /Edg/.test(d) ? "Edge" : /SamsungBrowser/.test(d) ? "Samsung Internet" : /Firefox|FxiOS/.test(d) ? "Firefox" : /Chrome|CriOS/.test(d) ? "Chrome" : /Safari/.test(d) ? "Safari" : "";
  return [os, br].filter(Boolean).join(", ") || "–";
}

async function pageFeedback(main) {
  const d = await api("/feedback");
  feedbackBadge(d.reports.filter((r) => r.status === "new").length);
  const filter = state.fbFilter || "open";
  const list = d.reports.filter((r) => filter === "all" || (filter === "open" ? r.status !== "solved" : r.status === filter));
  main.innerHTML = `<div class="toolbar"><select id="fbFilter" aria-label="${esc(T("status"))}">${[["open", T("fb_not_solved")], ...FB_STATUS.map((s) => [s, T(`fb_${s}`)]), ["all", T("fb_all")]].map(([k, l]) =>
        `<option value="${k}" ${k === filter ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
      <span class="muted small">${esc(T("fb_n", list.length, d.reports.length))}</span></div>
    <section class="panel">${list.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>#</th><th>${esc(T("fb_report"))}</th><th>${esc(T("fb_from"))}</th>
      <th>${esc(T("fb_device"))}</th><th>${esc(T("status"))}</th><th>${esc(T("sent"))}</th></tr></thead><tbody>
      ${list.map((r) => `<tr class="click" data-id="${r.id}"><td>${r.id}</td>
        <td><a href="#/feedback/${r.id}"><b>${esc(r.text.length > 110 ? `${r.text.slice(0, 110)}…` : r.text)}</b></a>
          <div class="small muted">${esc(T(`fb_${r.kind}`))}${r.shots.length ? ` · ${esc(T("fb_n_shots", r.shots.length))}` : ""}</div></td>
        <td>${esc(r.user?.name || "–")}<div class="small muted">${esc(r.group_name || "")}</div></td>
        <td>${esc(shortDevice(r.device))}<div class="small muted">${esc(r.app_version)}</div></td>
        <td><span class="pill ${FB_PILL[r.status]}">${esc(T(`fb_${r.status}`))}</span></td><td>${esc(ago(r.created_at))}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty">${esc(d.reports.length ? T("fb_none_here") : T("fb_empty"))}</div>`}</section>
    <section class="panel" style="margin-top:14px"><header><h2>${esc(T("fb_mail_title"))}</h2></header><form class="body" id="fbMail">
      <label class="field"><span>${esc(T("fb_mail_label"))}</span><input type="email" name="email" value="${esc(d.email)}" style="max-width:360px"></label>
      <p class="small muted">${esc(d.mail ? T("fb_mail_help") : T("fb_mail_off"))}</p><button class="btn primary">${esc(T("save"))}</button></form></section>`;
  $("#fbFilter").onchange = (e) => { state.fbFilter = e.target.value; pageFeedback(main).catch(fail); };
  $$("tr[data-id]", main).forEach((tr) => tr.onclick = () => { location.hash = `#/feedback/${tr.dataset.id}`; });
  $("#fbMail").onsubmit = async (e) => {
    e.preventDefault();
    try { await api("/feedback/email", { method: "POST", body: { email: e.target.email.value.trim() } }); toast(T("saved")); } catch (err) { fail(err); }
  };
}

async function pageReport(main, id) {
  const d = await api("/feedback");
  feedbackBadge(d.reports.filter((x) => x.status === "new").length);
  const r = d.reports.find((x) => x.id === id);
  if (!r) throw new Error(T("err_no_report"));
  const fact = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
  main.innerHTML = `<a class="crumb" href="#/feedback">← ${esc(T("nav_feedback"))}</a>
    <div class="headline"><h2>${esc(T(`fb_${r.kind}`))} #${r.id}</h2><span class="pill ${FB_PILL[r.status]}">${esc(T(`fb_${r.status}`))}</span><span style="flex:1"></span>
      ${r.user ? `<a class="btn" href="mailto:${encodeURIComponent(r.user.email)}?subject=${encodeURIComponent(`TotalMaint #${r.id}`)}">${I.mail}${esc(T("fb_reply"))}</a>` : ""}
      <button class="btn danger" id="del">${esc(T("delete"))}</button></div>
    <div class="grid2"><div class="stack">
      <section class="panel"><header><h2>${esc(T("fb_report"))}</h2></header><div class="body fb-text">${esc(r.text)}</div></section>
      ${r.shots.length ? `<section class="panel"><header><h2>${esc(T("fb_shots"))}</h2><span class="grow"></span><button class="btn small danger" id="delShots">${esc(T("fb_del_shots"))}</button></header>
        <div class="body fb-shots">${r.shots.map((s, i) => `<a href="/api/feedback/shots/${s}" target="_blank" rel="noopener"><img src="/api/feedback/shots/${s}" alt="${esc(T("fb_shot_n", i + 1))}"></a>`).join("")}</div></section>` : ""}
    </div><div class="stack">
      <section class="panel"><header><h2>${esc(T("fb_follow"))}</h2></header><form class="body" id="fbForm">
        <label class="field"><span>${esc(T("status"))}</span><select name="status">${FB_STATUS.map((s) => `<option value="${s}" ${s === r.status ? "selected" : ""}>${esc(T(`fb_${s}`))}</option>`).join("")}</select></label>
        <label class="field"><span>${esc(T("fb_note"))}</span><textarea name="note" rows="4" maxlength="5000">${esc(r.note)}</textarea></label>
        <button class="btn primary">${esc(T("save"))}</button></form></section>
      <section class="panel"><header><h2>${esc(T("fb_details"))}</h2></header><dl class="facts">
        ${fact(T("fb_from"), r.user ? `${esc(r.user.name)}<div class="small muted">${esc(r.user.email)}</div>` : "–")}
        ${fact(T("family"), r.group_id ? `<a href="#/families/${r.group_id}">${esc(r.group_name)}</a>` : "–")}
        ${fact(T("sent"), esc(dt(r.created_at)))}${fact(T("fb_page"), `<span class="mono">${esc(r.page || "–")}</span>`)}
        ${fact(T("fb_version"), esc(r.app_version))}${fact(T("language"), esc(r.lang.toUpperCase()))}
        ${fact(T("fb_last_error"), `<span class="mono">${esc(r.last_error || "–")}</span>`)}
        ${fact(T("fb_device"), `${esc(shortDevice(r.device))}<div class="small muted">${esc(r.device)}</div>`)}</dl></section>
    </div></div>`;
  $("#fbForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try { await api(`/feedback/${id}`, { method: "PUT", body: { status: f.elements.status.value, note: f.elements.note.value } }); toast(T("saved")); render(); } catch (err) { fail(err); }
  };
  $("#delShots")?.addEventListener("click", async () => {
    if (!(await confirmBox(T("fb_del_shots"), T("fb_del_shots_text"), T("delete")))) return;
    try { await api(`/feedback/${id}/shots`, { method: "DELETE" }); toast(T("deleted")); render(); } catch (e) { fail(e); }
  });
  $("#del").onclick = async () => {
    if (!(await confirmBox(T("fb_del_q"), T("fb_del_text"), T("delete")))) return;
    try { await api(`/feedback/${id}`, { method: "DELETE" }); toast(T("deleted")); location.hash = "#/feedback"; } catch (e) { fail(e); }
  };
}

// ---------------------------------------------------------------- e-mail
async function pageMail(main) {
  const d = await api("/mail");
  main.innerHTML = `<div class="grid2"><div class="stack">
      <section class="panel"><header><h2>${esc(T("smtp_settings"))}</h2><span class="sub">${esc(T("from_env"))}</span></header>
        <dl class="facts"><dt>${esc(T("status"))}</dt><dd>${d.configured ? `<span class="pill ok">${esc(T("smtp_on"))}</span>` : `<span class="pill bad">${esc(T("smtp_off"))}</span>`}</dd>
          <dt>Server</dt><dd class="mono">${esc(d.host || "–")}${d.host ? `:${d.port}` : ""}</dd><dt>${esc(T("user_smtp"))}</dt><dd class="mono">${esc(d.user || "–")}</dd>
          <dt>${esc(T("sender"))}</dt><dd class="mono">${esc(d.sender || "–")}</dd></dl>
        ${d.configured ? "" : `<div class="body small muted">${T("smtp_help")}</div>`}
        <div class="actions"><button class="btn primary" id="test">${I.send}${esc(T("send_test"))}</button></div></section>
    </div>
    <section class="panel"><header><h2>${esc(T("mail_log"))}</h2><span class="sub">${esc(T("last_100"))}</span></header>${feed(d.log, T("no_mail"))}</section></div>`;
  $("#test").onclick = () => testMailDialog();
}

// ---------------------------------------------------------------- settings
async function pageSettings(main) {
  const s = await api("/settings");
  const opt = (v, title, text) => `<label class="radio"><input type="radio" name="mode" value="${v}" ${s.signup_mode === v ? "checked" : ""}><span><b>${esc(title)}</b><span class="small muted">${esc(text)}</span></span></label>`;
  main.innerHTML = `<div class="grid2"><section class="panel"><header><h2>${esc(T("signup_title"))}</h2>
      <span class="sub">${esc(s.signup_from === "admin" ? T("chosen_here") : T("from_env"))}</span></header><div class="body">
      ${opt("open", T("open_title"), T("open_text"))}
      ${opt("code", T("code_title"), T("code_text"))}
      ${opt("closed", T("closed_title"), T("closed_text"))}
      <label class="field" id="codeField" ${s.signup_mode === "code" ? "" : "hidden"}><span>${esc(T("code"))}</span>
        <span style="display:flex;gap:8px"><input id="code" value="${esc(s.signup_code)}" style="flex:1"><button class="btn" type="button" id="gen">${esc(T("generate"))}</button></span></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="save">${esc(T("save"))}</button>
        ${s.signup_from === "admin" ? `<button class="btn" id="env">${esc(T("back_to_env"))}</button>` : ""}</div></div></section>
    <section class="panel"><header><h2>${esc(T("other_values"))}</h2><span class="sub">${esc(T("other_values_sub"))}</span></header>
      <dl class="facts"><dt>${esc(T("app_address"))}</dt><dd class="mono">${esc(s.public_url)}</dd>
        <dt>${esc(T("invite_validity"))}</dt><dd>${esc(T("n_days", s.invite_days))} <span class="muted mono">INVITE_DAYS</span></dd>
        <dt>${esc(T("reset_validity"))}</dt><dd>${esc(T("n_hours", s.reset_hours))} <span class="muted mono">RESET_HOURS</span></dd>
        <dt>${esc(T("admin_session"))}</dt><dd>${esc(T("n_hours", s.session_hours))} <span class="muted mono">ADMIN_SESSION_HOURS</span></dd>
        <dt>${esc(T("allowed_nets"))}</dt><dd class="mono small">${esc(s.allow_nets)}</dd></dl></section></div>`;
  $$('input[name="mode"]', main).forEach((r) => r.onchange = () => { $("#codeField").hidden = r.value !== "code" || !r.checked; });
  $("#gen").onclick = async () => { try { $("#code").value = (await api("/settings/new-code")).code; } catch (e) { fail(e); } };
  $("#save").onclick = async () => {
    const mode = $('input[name="mode"]:checked', main)?.value;
    try { await api("/settings/signup", { method: "PUT", body: { mode, code: $("#code").value } }); toast(T("saved")); render(); } catch (e) { fail(e); }
  };
  $("#env")?.addEventListener("click", async () => {
    try { await api("/settings/signup", { method: "PUT", body: { mode: "env" } }); toast(T("env_now")); render(); } catch (e) { fail(e); }
  });
}

// ---------------------------------------------------------------- default lists: types of thing and templates
const nm3 = (o) => (o?.[LANG] || o?.en || "");
const ICON_LABEL = (k) => ({ home: "🏠", car: "🚗", boat: "⛵", cabin: "🛖", bicycle: "🚲", motorcycle: "🏍", scooter: "🛴", other: "▫️" }[k] || "▫️");
function statePills(x) {
  const p = [];
  if (!x.active) p.push(`<span class="pill warn">${esc(T("hidden"))}</span>`);
  if (!x.builtin) p.push(`<span class="pill ok">${esc(T("added_here"))}</span>`);
  else if (x.customized) p.push(`<span class="pill">${esc(T("changed"))}</span>`);
  else p.push(`<span class="pill muted-pill">${esc(T("original"))}</span>`);
  return p.join("");
}
const otherNames = (o) => LANGS.filter((l) => l !== LANG && o[l]).map((l) => `${l.toUpperCase()} ${esc(o[l])}`).join(" · ");

async function pageLists(main) {
  const d = await api("/lists");
  state.lists = d;
  const filter = state.tplKind || "";
  const kindOf = Object.fromEntries(d.kinds.map((k) => [k.key, k]));
  const tpls = d.templates.filter((t) => !filter || t.kind === filter)
    .sort((a, b) => d.kinds.findIndex((k) => k.key === a.kind) - d.kinds.findIndex((k) => k.key === b.kind) || a.position - b.position || a.id - b.id);
  const moveBtns = (attr, id) => `<span class="mv"><button class="iconbtn" data-${attr}-up="${esc(id)}" title="${esc(T("move_up"))}">${I.up}</button><button class="iconbtn" data-${attr}-down="${esc(id)}" title="${esc(T("move_down"))}">${I.down}</button></span>`;
  main.innerHTML = `<p class="lead">${T("lists_lead")}</p>
    <section class="panel"><header><h2>${esc(T("kinds_title"))}</h2><span class="sub">${esc(T("kinds_sub"))}</span><span class="grow"></span>
      <button class="btn small primary" id="addKind">${I.plus}${esc(T("add_kind"))}</button></header>
      <div class="tablewrap"><table class="t"><thead><tr><th></th><th>${esc(T("name"))}</th><th>${esc(T("code_key"))}</th>
        <th class="num">${esc(T("things"))}</th><th class="num">${esc(T("templates"))}</th><th>${esc(T("status"))}</th><th></th></tr></thead>
      <tbody>${d.kinds.map((k) => `<tr class="${k.active ? "" : "off"}"><td style="width:70px">${moveBtns("k", k.key)}</td>
        <td><span class="ico">${ICON_LABEL(k.icon)}</span> <b>${esc(nm3(k.name))}</b><div class="small muted">${otherNames(k.name)}</div></td>
        <td class="mono small">${esc(k.key)}</td><td class="num">${k.things}</td>
        <td class="num"><a href="#/lists" data-filter="${esc(k.key)}">${k.templates}</a></td><td>${statePills(k)}</td>
        <td class="act"><button class="btn small" data-kedit="${esc(k.key)}">${esc(T("edit"))}</button>
          ${k.builtin && k.customized ? `<button class="btn small" data-kreset="${esc(k.key)}">${esc(T("reset"))}</button>` : ""}
          ${k.builtin ? "" : `<button class="btn small danger" data-kdel="${esc(k.key)}">${esc(T("delete"))}</button>`}</td></tr>`).join("")}</tbody></table></div></section>
    <section class="panel" style="margin-top:14px"><header><h2>${esc(T("templates_title"))}</h2><span class="sub">${esc(T("templates_sub"))}</span><span class="grow"></span>
      <select id="kindFilter" class="sel"><option value="">${esc(T("all_kinds"))}</option>${d.kinds.map((k) =>
        `<option value="${esc(k.key)}" ${k.key === filter ? "selected" : ""}>${esc(nm3(k.name))}</option>`).join("")}</select>
      <button class="btn small primary" id="addTpl">${I.plus}${esc(T("add_template"))}</button></header>
      <div class="tablewrap"><table class="t"><thead><tr><th></th><th>${esc(T("tpl_name"))}</th><th>${esc(T("kind"))}</th>
        <th class="num">${esc(T("components"))}</th><th class="num">${esc(T("tasks"))}</th><th>${esc(T("status"))}</th><th></th></tr></thead>
      <tbody>${tpls.map((t) => `<tr class="click ${t.active ? "" : "off"}" data-open="${t.id}"><td style="width:70px">${moveBtns("t", t.id)}</td>
        <td><b>${esc(nm3(t.name))}</b><div class="small muted">${otherNames(t.name)}</div></td>
        <td>${esc(nm3(kindOf[t.kind]?.name) || t.kind)}</td><td class="num">${t.components}</td><td class="num">${t.tasks}</td>
        <td>${statePills(t)}</td>
        <td class="act"><button class="btn small" data-topen="${t.id}">${esc(T("edit"))}</button><button class="btn small" data-tcopy="${t.id}" title="${esc(T("copy_title"))}">${esc(T("copy"))}</button>
          ${t.builtin && t.customized ? `<button class="btn small" data-treset="${t.id}">${esc(T("reset"))}</button>` : ""}
          ${t.builtin ? "" : `<button class="btn small danger" data-tdel="${t.id}">${esc(T("delete"))}</button>`}</td></tr>`).join("")}</tbody></table></div>
      ${tpls.length ? "" : `<div class="empty">${esc(T("no_templates"))}</div>`}</section>`;

  const reload = () => pageLists(main).catch(fail);
  const act = async (fn, msg) => { try { await fn(); if (msg) toast(msg); reload(); } catch (e) { fail(e); } };
  $("#kindFilter").onchange = (e) => { state.tplKind = e.target.value; reload(); };
  $$("[data-filter]", main).forEach((a) => a.onclick = (e) => { e.preventDefault(); state.tplKind = a.dataset.filter; reload(); });
  $("#addKind").onclick = () => kindDialog(null, reload);
  $("#addTpl").onclick = () => { location.hash = `#/lists/new`; };
  $$("[data-kedit]", main).forEach((b) => b.onclick = () => kindDialog(d.kinds.find((k) => k.key === b.dataset.kedit), reload));
  $$("[data-k-up]", main).forEach((b) => b.onclick = () => act(() => api(`/kinds/${b.dataset.kUp}/move`, { method: "POST", body: { up: true } })));
  $$("[data-k-down]", main).forEach((b) => b.onclick = () => act(() => api(`/kinds/${b.dataset.kDown}/move`, { method: "POST", body: { up: false } })));
  $$("[data-kreset]", main).forEach((b) => b.onclick = async () => {
    if (await confirmBox(T("reset_q"), T("reset_kind_text"), T("reset"), false)) act(() => api(`/kinds/${b.dataset.kreset}/reset`, { method: "POST" }), T("reset_done"));
  });
  $$("[data-kdel]", main).forEach((b) => b.onclick = async () => {
    if (await confirmBox(T("delete_kind_q"), T("delete_kind_text"), T("delete"))) act(() => api(`/kinds/${b.dataset.kdel}`, { method: "DELETE" }), T("deleted"));
  });
  $$("tr[data-open]", main).forEach((tr) => tr.onclick = (e) => { if (!e.target.closest("button") || e.target.closest("[data-topen]")) location.hash = `#/lists/${tr.dataset.open}`; });
  $$("[data-t-up]", main).forEach((b) => b.onclick = () => act(() => api(`/templates/${b.dataset.tUp}/move`, { method: "POST", body: { up: true } })));
  $$("[data-t-down]", main).forEach((b) => b.onclick = () => act(() => api(`/templates/${b.dataset.tDown}/move`, { method: "POST", body: { up: false } })));
  $$("[data-tcopy]", main).forEach((b) => b.onclick = async () => {
    try { const r = await api(`/templates/${b.dataset.tcopy}/copy`, { method: "POST" }); toast(T("copied_tpl")); location.hash = `#/lists/${r.id}`; } catch (e) { fail(e); }
  });
  $$("[data-treset]", main).forEach((b) => b.onclick = async () => {
    if (await confirmBox(T("reset_q"), T("reset_tpl_text"), T("reset"), false)) act(() => api(`/templates/${b.dataset.treset}/reset`, { method: "POST" }), T("reset_done"));
  });
  $$("[data-tdel]", main).forEach((b) => b.onclick = async () => {
    if (await confirmBox(T("delete_tpl_q"), T("delete_tpl_text"), T("delete"))) act(() => api(`/templates/${b.dataset.tdel}`, { method: "DELETE" }), T("deleted"));
  });
}

const langInputs = (prefix, values = {}, { textarea = false, max = 120 } = {}) => `<div class="langs3">${["en", "no", "it"].map((l) =>
  `<label class="field"><span>${l.toUpperCase()}${l === "en" && !textarea ? " *" : ""}</span>${textarea
    ? `<textarea data-l="${prefix}.${l}" rows="3">${esc(values?.[l] || "")}</textarea>`
    : `<input data-l="${prefix}.${l}" maxlength="${max}" value="${esc(values?.[l] || "")}">`}</label>`).join("")}</div>`;
const readLangs = (root, prefix) => Object.fromEntries(["en", "no", "it"].map((l) => [l, ($(`[data-l="${prefix}.${l}"]`, root)?.value || "").trim()]));

function kindDialog(k, after) {
  const icons = state.lists?.icons || ["home", "car", "boat", "cabin", "bicycle", "motorcycle", "scooter", "other"];
  const b = modal(k ? T("edit_kind", nm3(k.name)) : T("add_kind"), `
    <div class="field"><span>${esc(T("name"))}</span>${langInputs("kn", k?.name, { max: 60 })}</div>
    ${k ? "" : `<label class="field"><span>${esc(T("code_key"))}</span><input id="kkey" maxlength="30" placeholder="caravan"><small class="muted">${esc(T("code_key_help"))}</small></label>`}
    <label class="field"><span>${esc(T("icon"))}</span><select id="kicon">${icons.map((i) =>
      `<option value="${i}" ${(k?.icon || "other") === i ? "selected" : ""}>${ICON_LABEL(i)} ${esc(T(`icon_${i}`))}</option>`).join("")}</select></label>
    <label class="check"><input type="checkbox" id="kactive" ${!k || k.active ? "checked" : ""}> ${esc(T("visible_in_app"))}</label>
    ${k && k.things && k.active ? `<p class="small muted">${esc(T("hide_kind_note", k.things))}</p>` : ""}`,
    `<button class="btn" data-close>${esc(T("cancel"))}</button><button class="btn primary" data-ok>${esc(T("save"))}</button>`);
  b.querySelector(".modal").classList.add("wide");
  const nameEn = $('[data-l="kn.en"]', b);
  if (!k) nameEn.oninput = () => { const key = $("#kkey", b); if (!key.dataset.touched) key.value = nameEn.value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30); };
  $("#kkey", b)?.addEventListener("input", (e) => { e.target.dataset.touched = "1"; });
  nameEn.focus();
  $("[data-ok]", b).onclick = async () => {
    const body = { name: readLangs(b, "kn"), icon: $("#kicon", b).value, active: $("#kactive", b).checked };
    try {
      if (k) await api(`/kinds/${k.key}`, { method: "PUT", body });
      else await api("/kinds", { method: "POST", body: { ...body, key: $("#kkey", b).value.trim() } });
      closeModal(); toast(T("saved")); after();
    } catch (e) { fail(e); }
  };
}

// template editor: its own page, because a template has many fields in three languages
async function pageTemplate(main, id) {
  const isNew = id === "new";
  const [lists, tpl] = await Promise.all([state.lists ? Promise.resolve(state.lists) : api("/lists"), isNew ? null : api(`/templates/${id}`)]);
  state.lists = lists;
  const units = lists.units;
  let data = tpl ? structuredClone(tpl.data) : { name: { en: "", no: "", it: "" }, components: [], tasks: [{ title: {}, every: 1, unit: "years", component: null, season: null }] };
  let kind = tpl?.kind || state.tplKind || lists.kinds[0]?.key;
  let active = tpl ? tpl.active : true;
  $(".top h1").textContent = tpl ? nm3(tpl.name) : T("add_template");
  let seq = 0;
  const newKey = () => { let k; do { k = `c${Date.now().toString(36)}${seq++}`; } while (data.components.some((c) => c.key === k)); return k; };
  const months = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString(LOCALE, { month: "long" }));
  const monthsShort = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString(LOCALE, { month: "short" }).replace(".", ""));
  // day + month pickers ("–" = not set); cls = "s" (fixed date), "pf" / "pt" (pause from / to)
  const dayMonth = (cls, md) => {
    const mm = md ? String(Number(md.slice(0, 2))) : "", dd = md ? String(Number(md.slice(3))) : "";
    return `<span class="season"><select class="${cls}day"><option value="">–</option>${Array.from({ length: 31 }, (_, d) => `<option ${String(d + 1) === dd ? "selected" : ""}>${d + 1}</option>`).join("")}</select>
      <select class="${cls}month"><option value="">–</option>${months.map((mn, mi) => `<option value="${mi + 1}" ${String(mi + 1) === mm ? "selected" : ""}>${esc(mn)}</option>`).join("")}</select></span>`;
  };
  const readMd = (row, cls) => {
    const m = $(`.${cls}month`, row).value, d = $(`.${cls}day`, row).value;
    return m && d ? `${m.padStart(2, "0")}-${d.padStart(2, "0")}` : null;
  };

  // read everything on screen back into `data` (before redrawing or saving)
  const collect = () => {
    data.name = readLangs(main, "name");
    kind = $("#tkind", main).value; active = $("#tactive", main).checked;
    data.components = $$(".comp", main).map((row) => ({ key: row.dataset.key, name: readLangs(row, `c.${row.dataset.key}`) }));
    data.tasks = $$(".task", main).map((row) => {
      const i = row.dataset.i;
      const desc = readLangs(row, `d.${i}`);
      const out = { title: readLangs(row, `t.${i}`), description: Object.values(desc).some(Boolean) ? desc : null,
        every: Number($(".every", row).value), unit: $(".unit", row).value, component: $(".tcomp", row).value || null,
        season: readMd(row, "s") };
      const skip = $$(".pm:checked", row).map((c) => Number(c.value));
      if (skip.length) out.skip_months = skip;
      const pf = readMd(row, "pf"), pt = readMd(row, "pt");
      // half a period is sent as it is, so the server can say what is missing
      if (pf || pt) { out.pause_from = pf; out.pause_to = pt; }
      return out;
    });
  };

  const draw = () => {
    const compOpts = (sel) => `<option value="">${esc(T("no_component"))}</option>` + data.components.map((c) =>
      `<option value="${esc(c.key)}" ${c.key === sel ? "selected" : ""}>${esc(nm3(c.name) || T("new_component"))}</option>`).join("");
    main.innerHTML = `<a class="crumb" href="#/lists">← ${esc(T("nav_lists"))}</a>
      <div class="headline"><h2>${esc(nm3(data.name) || T("add_template"))}</h2>${tpl ? statePills(tpl) : ""}<span class="grow" style="flex:1"></span>
        ${tpl?.builtin && tpl.customized ? `<button class="btn" id="treset">${esc(T("reset"))}</button>` : ""}
        <button class="btn" id="tcancel">${esc(T("cancel"))}</button><button class="btn primary" id="tsave">${esc(T("save"))}</button></div>
      ${tpl?.builtin ? `<p class="note-box">${esc(tpl.customized ? T("builtin_changed_note") : T("builtin_note"))}</p>` : ""}
      <section class="panel"><header><h2>${esc(T("general"))}</h2></header><div class="body">
        <div class="field"><span>${esc(T("tpl_name"))}</span>${langInputs("name", data.name)}</div>
        <div class="row2"><label class="field"><span>${esc(T("kind"))}</span><select id="tkind">${lists.kinds.map((k) =>
          `<option value="${esc(k.key)}" ${k.key === kind ? "selected" : ""}>${esc(nm3(k.name))}${k.active ? "" : ` (${esc(T("hidden"))})`}</option>`).join("")}</select></label>
          <label class="check" style="align-self:end;margin-bottom:18px"><input type="checkbox" id="tactive" ${active ? "checked" : ""}> ${esc(T("visible_in_app"))}</label></div>
      </div></section>
      <section class="panel" style="margin-top:14px"><header><h2>${esc(T("components"))}</h2><span class="sub">${esc(T("components_sub"))}</span><span class="grow"></span>
        <button class="btn small" id="addComp">${I.plus}${esc(T("add_component"))}</button></header>
        ${data.components.length ? data.components.map((c) => `<div class="comp edrow" data-key="${esc(c.key)}">${langInputs(`c.${c.key}`, c.name)}
          <button class="iconbtn danger" data-delcomp="${esc(c.key)}" title="${esc(T("delete"))}">${I.trash}</button></div>`).join("")
        : `<div class="empty">${esc(T("no_components"))}</div>`}</section>
      <section class="panel" style="margin-top:14px"><header><h2>${esc(T("tasks"))}</h2><span class="sub">${esc(T("n_tasks", data.tasks.length))}</span></header>
        ${data.tasks.map((t, i) => `<div class="task" data-i="${i}">
          <div class="task-head"><b>${i + 1}.</b><span class="grow"></span>
            <button class="iconbtn" data-tup="${i}" title="${esc(T("move_up"))}" ${i ? "" : "disabled"}>${I.up}</button>
            <button class="iconbtn" data-tdown="${i}" title="${esc(T("move_down"))}" ${i < data.tasks.length - 1 ? "" : "disabled"}>${I.down}</button>
            <button class="iconbtn danger" data-tdel="${i}" title="${esc(T("delete"))}">${I.trash}</button></div>
          <div class="field"><span>${esc(T("task_title"))}</span>${langInputs(`t.${i}`, t.title, { max: 200 })}</div>
          <div class="row4">
            <label class="field"><span>${esc(T("every"))}</span><input type="number" class="every" min="1" max="1000" step="1" value="${esc(t.every)}"></label>
            <label class="field"><span>${esc(T("unit"))}</span><select class="unit">${units.map((u) => `<option value="${u}" ${u === t.unit ? "selected" : ""}>${esc(T(`unit_${u}`))}</option>`).join("")}</select></label>
            <label class="field"><span>${esc(T("component"))}</span><select class="tcomp">${compOpts(t.component)}</select></label>
            <div class="field"><span title="${esc(T("season_help"))}">${esc(T("season"))} <span class="muted small">${esc(T("optional"))}</span></span>
              ${dayMonth("s", t.season)}</div>
          </div>
          <div class="pause"><div class="pause-title" title="${esc(T("pause_help"))}">${esc(T("pause"))} <span class="muted small">${esc(T("optional"))}</span></div>
            <div class="pause-grid">
              <div class="field"><span>${esc(T("pause_months"))}</span><div class="pmonths">${monthsShort.map((mn, mi) =>
                `<label class="pmchip"><input type="checkbox" class="pm" value="${mi + 1}" ${(t.skip_months || []).includes(mi + 1) ? "checked" : ""}><span>${esc(mn)}</span></label>`).join("")}</div></div>
              <div class="field"><span>${esc(T("pause_period"))}</span><div class="pperiod">
                <span class="muted small">${esc(T("pause_from"))}</span>${dayMonth("pf", t.pause_from)}
                <span class="muted small">${esc(T("pause_to"))}</span>${dayMonth("pt", t.pause_to)}</div></div>
            </div>
            <p class="muted small" style="margin:4px 0 0">${esc(T("pause_help"))}</p></div>
          <details ${t.description ? "" : ""}><summary>${esc(T("description"))}${t.description ? "" : ` <span class="muted small">(${esc(T("empty"))})</span>`}</summary>
            ${langInputs(`d.${i}`, t.description || {}, { textarea: true })}</details>
        </div>`).join("")}
        <div class="actions"><button class="btn" id="addTask">${I.plus}${esc(T("add_task"))}</button></div></section>
      <div class="actions" style="padding:14px 0;justify-content:flex-end">
        ${tpl && !tpl.builtin ? `<button class="btn danger" id="tdelete" style="margin-right:auto">${esc(T("delete"))}</button>` : ""}
        <button class="btn" id="tcancel2">${esc(T("cancel"))}</button><button class="btn primary" id="tsave2">${esc(T("save"))}</button></div>`;
    wire();
  };

  const wire = () => {
    main.oninput = main.onchange = () => { state.dirty = true; };
    $("#addComp").onclick = () => { collect(); data.components.push({ key: newKey(), name: {} }); state.dirty = true; draw(); $$(".comp input", main).at(-3)?.focus(); };
    $$("[data-delcomp]", main).forEach((b) => b.onclick = () => {
      collect(); const k = b.dataset.delcomp;
      data.components = data.components.filter((c) => c.key !== k);
      data.tasks.forEach((t) => { if (t.component === k) t.component = null; });
      state.dirty = true; draw();
    });
    $("#addTask").onclick = () => { collect(); data.tasks.push({ title: {}, every: 1, unit: "years", component: null, season: null }); state.dirty = true; draw(); $$(".task", main).at(-1)?.querySelector("input")?.focus(); };
    $$("[data-tdel]", main).forEach((b) => b.onclick = () => { collect(); data.tasks.splice(Number(b.dataset.tdel), 1); state.dirty = true; draw(); });
    const swap = (i, j) => { collect(); [data.tasks[i], data.tasks[j]] = [data.tasks[j], data.tasks[i]]; state.dirty = true; draw(); };
    $$("[data-tup]", main).forEach((b) => b.onclick = () => swap(Number(b.dataset.tup), Number(b.dataset.tup) - 1));
    $$("[data-tdown]", main).forEach((b) => b.onclick = () => swap(Number(b.dataset.tdown), Number(b.dataset.tdown) + 1));
    // component names change the option labels of the task selects (in place, so typing isn't interrupted)
    $$(".comp input", main).forEach((inp) => inp.oninput = () => {
      const row = inp.closest(".comp"), key = row.dataset.key;
      const label = nm3(readLangs(row, `c.${key}`)) || T("new_component");
      $$(`.tcomp option[value="${CSS.escape(key)}"]`, main).forEach((o) => { o.textContent = label; });
    });
    const save = async () => {
      collect();
      const body = { kind, active, data };
      try {
        if (isNew) { const r = await api("/templates", { method: "POST", body }); state.dirty = false; toast(T("saved")); location.hash = `#/lists/${r.id}`; }
        else { await api(`/templates/${id}`, { method: "PUT", body }); state.dirty = false; toast(T("saved")); state.lists = null; render(); }
      } catch (e) { fail(e); }
    };
    const cancel = () => { location.hash = "#/lists"; };
    $("#tsave").onclick = $("#tsave2").onclick = save;
    $("#tcancel").onclick = $("#tcancel2").onclick = cancel;
    $("#treset")?.addEventListener("click", async () => {
      if (!(await confirmBox(T("reset_q"), T("reset_tpl_text"), T("reset"), false))) return;
      try { await api(`/templates/${id}/reset`, { method: "POST" }); state.dirty = false; toast(T("reset_done")); render(); } catch (e) { fail(e); }
    });
    $("#tdelete")?.addEventListener("click", async () => {
      if (!(await confirmBox(T("delete_tpl_q"), T("delete_tpl_text"), T("delete")))) return;
      try { await api(`/templates/${id}`, { method: "DELETE" }); state.dirty = false; toast(T("deleted")); location.hash = "#/lists"; } catch (e) { fail(e); }
    });
  };
  draw();
}

// ---------------------------------------------------------------- backups
async function pageBackups(main) {
  const d = await api("/backups");
  main.innerHTML = `<div class="grid2"><section class="panel"><header><h2>${esc(T("db_backups"))}</h2><span class="sub">${esc(T("n_files_keep", d.files.length))}</span>
      <span class="grow"></span><button class="btn primary small" id="now">${I.backup}${esc(T("backup_now"))}</button></header>
      ${d.files.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>${esc(T("file"))}</th><th>${esc(T("date"))}</th><th class="num">${esc(T("size"))}</th><th></th></tr></thead><tbody>
      ${d.files.map((f) => `<tr><td class="mono">${esc(f.name)}</td><td>${dt(f.at)}</td><td class="num">${bytes(f.size)}</td>
        <td class="act"><a class="btn small" href="/api/backups/${encodeURIComponent(f.name)}">${esc(T("download"))}</a></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty">${esc(T("no_backups"))}</div>`}</section>
    <section class="panel"><header><h2>${esc(T("where_how"))}</h2></header>
      <dl class="facts"><dt>${esc(T("folder"))}</dt><dd class="mono small">${esc(d.dir)}</dd><dt>${esc(T("database"))}</dt><dd>${esc(d.kind)}</dd>
        <dt>${esc(T("free_space"))}</dt><dd>${esc(T("of", bytes(d.disk_free), bytes(d.disk_total)))}</dd></dl>
      <div class="body small muted">${T("backup_help")}</div></section></div>`;
  $("#now").onclick = () => doBackup();
}

// ---------------------------------------------------------------- database & system
async function pageDatabase(main) {
  const s = await api("/system");
  const adminer = s.adminer_url || `${location.protocol}//${location.hostname}:8082/?pgsql=db&username=totalmaint&db=totalmaint`;
  main.innerHTML = `<div class="grid2"><section class="panel"><header><h2>${esc(T("tables"))}</h2><span class="sub">${esc(s.database)} · ${bytes(s.database_size)}</span></header>
      <div class="tablewrap"><table class="t"><thead><tr><th>${esc(T("table"))}</th><th class="num">${esc(T("rows"))}</th></tr></thead><tbody>
      ${s.tables.map((t) => `<tr><td class="mono">${esc(t.name)}</td><td class="num">${n(t.rows)}</td></tr>`).join("")}</tbody></table></div></section>
    <section class="panel"><header><h2>Adminer</h2><span class="sub">${esc(T("adminer_sub"))}</span></header>
      <div class="body"><p style="margin-top:0">${T("adminer_text")}</p>
        <p class="small muted">${esc(T("adminer_warn"))}</p>
        <a class="btn primary" href="${esc(adminer)}" target="_blank" rel="noopener">${I.ext}${esc(T("open_adminer"))}</a></div></section></div>`;
}

async function pageSystem(main) {
  const s = await api("/system");
  main.innerHTML = `<div class="grid2"><section class="panel"><header><h2>${esc(T("nav_system"))}</h2></header>
    <dl class="facts"><dt>TotalMaint</dt><dd><b>${esc(s.version)}</b></dd><dt>Python</dt><dd>${esc(s.python)}</dd><dt>${esc(T("system_sys"))}</dt><dd class="small">${esc(s.platform)}</dd>
      <dt>${esc(T("database"))}</dt><dd>${esc(s.database)} · <span class="mono small">${esc(s.database_where)}</span></dd><dt>${esc(T("db_size"))}</dt><dd>${bytes(s.database_size)}</dd>
      <dt>${esc(T("attachments"))}</dt><dd>${esc(T("n_files", n(s.uploads)))} · ${bytes(s.uploads_size)}</dd><dt>${esc(T("started"))}</dt><dd>${dt(s.started_at)}</dd><dt>${esc(T("timezone"))}</dt><dd>${esc(s.timezone)}</dd></dl></section>
    <section class="panel"><header><h2>${esc(T("server_log"))}</h2></header><div class="body small">${T("server_log_text")}</div></section></div>`;
}

async function pageLog(main, before = null, kind = state.logKind || "") {
  const d = await api(`/events?${kind ? `kind=${kind}&` : ""}${before ? `before=${before}` : ""}`);
  const opts = Object.keys(d.kinds).map((k) => `<option value="${k}" ${k === kind ? "selected" : ""}>${esc(kindLabel(k))}</option>`).join("");
  if (!before) {
    main.innerHTML = `<div class="toolbar"><select id="kind"><option value="">${esc(T("all_events"))}</option>${opts}</select></div>
      <section class="panel"><div id="list"></div></section><div style="margin-top:10px"><button class="btn" id="more" hidden>${esc(T("more"))}</button></div>`;
    $("#kind").onchange = (e) => { state.logKind = e.target.value; pageLog(main, null, e.target.value); };
  }
  const list = $("#list");
  list.insertAdjacentHTML("beforeend", feed(d.events, T("no_events")));
  const last = d.events[d.events.length - 1];
  $("#more").hidden = d.events.length < 100;
  $("#more").onclick = () => pageLog(main, last.id, kind);
}

setLang(LANG);
render();
