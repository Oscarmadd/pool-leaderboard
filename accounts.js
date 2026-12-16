// Player accounts (name + password) and comments on each game, using Supabase.
// Needs supabase-config.js filled in and supabase/setup.sql run; without them the page works as before, read-only.
import { supabaseUrl, supabaseKey, loginDomain } from "./supabase-config.js";

const $ = id => document.getElementById(id);
const say = (el, t, bad) => { el.textContent = t; el.classList.toggle("bad", !!bad); };
const slug = n => n.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const emailFor = player => `${slug(player)}@${loginDomain}`;

if (supabaseUrl && supabaseKey) start().catch(e => console.error("Accounts unavailable:", e));

async function start() {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm");
  const sb = createClient(supabaseUrl, supabaseKey);
  let me = null;           // { uid, player }
  let comments = {};       // GameIndex -> [comment]
  const open = new Set();  // GameIndex with its thread open
  const removing = new Set(); // web-logged games with the remove form open
  const savedPw = () => { try { return localStorage.getItem("poolEntryPw") || ""; } catch (e) { return ""; } };

  // ---------- log in / sign up dialog ----------
  const dlg = document.createElement("dialog");
  dlg.innerHTML = `<form method="dialog" id="authForm">
    <h2 id="authTitle">Log in</h2>
    <label for="authName">Your name</label><select id="authName"></select>
    <label for="authPw">Password</label><input id="authPw" type="password" autocomplete="current-password" minlength="6" required>
    <p class="msg" id="authMsg" role="status"></p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
      <button class="btn" id="authGo" type="submit">Log in</button>
      <button class="btn ghost" id="authCancel" type="button">Cancel</button>
    </div>
    <p class="note" style="margin:12px 0 0"><button class="linkbtn" id="authSwitch" type="button">First time? Create your account</button></p>
  </form>`;
  document.body.appendChild(dlg);
  let mode = "login";
  const setMode = m => {
    mode = m;
    $("authTitle").textContent = m == "login" ? "Log in" : "Create your account";
    $("authGo").textContent = m == "login" ? "Log in" : "Create account";
    $("authSwitch").textContent = m == "login" ? "First time? Create your account" : "Already have an account? Log in";
    $("authPw").autocomplete = m == "login" ? "current-password" : "new-password";
    say($("authMsg"), m == "signup" ? "Pick your name as it appears on the leaderboard. At least 6 characters for the password." : "");
  };
  const openAuth = m => {
    const names = [...new Set((window.pool?.P || []).map(p => p.name))];
    $("authName").innerHTML = names.map(n => `<option>${window.pool.esc(n)}</option>`).join("");
    $("authPw").value = ""; setMode(m); dlg.showModal();
  };
  $("authSwitch").onclick = () => setMode(mode == "login" ? "signup" : "login");
  $("authCancel").onclick = () => dlg.close();
  $("authForm").onsubmit = async e => {
    e.preventDefault();
    const player = $("authName").value, pw = $("authPw").value;
    if (pw.length < 6) return say($("authMsg"), "Use at least 6 characters.", 1);
    $("authGo").disabled = true;
    try {
      if (mode == "login") {
        const { error } = await sb.auth.signInWithPassword({ email: emailFor(player), password: pw });
        if (error) throw error;
      } else {
        const { data: taken } = await sb.from("profiles").select("id").eq("player", player).maybeSingle();
        if (taken) throw { code: "name-taken" };
        const { data, error } = await sb.auth.signUp({ email: emailFor(player), password: pw });
        if (error) throw error;
        if (!data.session) throw { code: "confirm-on" };
        const { error: e2 } = await sb.from("profiles").insert({ id: data.user.id, player });
        if (e2) throw e2.code == "23505" ? { code: "name-taken" } : e2;
        await loadMe(data.session.user);
      }
      dlg.close();
    } catch (err) {
      const c = String(err?.code || err?.message || "");
      say($("authMsg"),
        c == "name-taken" || c.includes("already") ? `${player} already has an account. Log in instead.` :
        c.includes("invalid_credentials") || c.includes("Invalid login") ? "That name and password don't match." :
        c.includes("rate") ? "Too many tries. Wait a minute and try again." :
        c == "confirm-on" ? "Account made, but Supabase is set to confirm emails. Turn off Confirm email in Supabase (Authentication > Sign In / Providers > Email)." :
        "Something went wrong (" + (c || "error") + "). Try again.", 1);
    }
    $("authGo").disabled = false;
  };

  // ---------- header bar ----------
  const bar = $("acctBar");
  function renderBar() {
    bar.hidden = false;
    const P = window.pool, ti = me && P?.tierInfo(me.player);
    bar.innerHTML = me
      ? `<div class="btns"><button id="goAcct" type="button">Profile</button><button id="logout" type="button">Log out</button></div>${ti ? `<div class="me"><div class="holo" id="holo"><div class="in">${P.badge(me.player, 112)}<span class="sweep"></span><span class="shine"></span><span class="glare"></span></div></div>
          <div style="flex:1"><div><span class="who"></span> · <b style="color:${ti.t.c};filter:brightness(1.35)">${ti.t.n}</b></div>
          <div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(ti.pct * 100)}" aria-label="Progress to next rank"><i style="width:${ti.pct * 100}%;background:${ti.next ? ti.next.c : ti.t.c}"></i></div>
          <div class="sm">${ti.next ? `${ti.toNext} pts to ${ti.next.n}` : "Top rank"}${ti.toDrop != null ? ` · ${ti.toDrop} pts above dropping to ${P.TIERS[ti.i - 1].n}` : " · can't drop lower"}</div></div></div>`
        : `<span>Logged in as <span class="who"></span></span>`}`
      : `<button id="login" type="button">Log in</button>`;
    if (me) {
      bar.querySelector(".who").textContent = P?.nameOf(me.player) || me.player;
      const h = $("holo");
      if (h && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const inner = h.firstElementChild;
        h.onpointermove = e => {
          const r = h.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
          inner.style.transform = `rotateY(${(x - .5) * 50}deg) rotateX(${(.5 - y) * 50}deg) scale(1.15)`;
          inner.style.setProperty("--mx", x * 100 + "%"); inner.style.setProperty("--my", y * 100 + "%"); inner.style.setProperty("--gx", (30 + x * 40) + "%"); inner.style.setProperty("--gy", (25 + y * 50) + "%");
        };
        h.onpointerleave = () => { inner.style.transform = ""; };
      }
      $("goAcct").onclick = () => { location.hash = "profile"; };
      $("logout").onclick = async () => { await sb.auth.signOut(); me = null; refresh(); };
    } else $("login").onclick = () => openAuth("login");
  }

  // ---------- my account ----------
  function renderAccount() {
    const sec = $("account"), P = window.pool;
    if (!P) return;
    if (!me) { sec.innerHTML = `<h2>Profile</h2><p class="note">Log in to see your rank, record, rivals and comments.</p><button class="btn" id="profLogin" type="button">Log in</button>`; $("profLogin").onclick = () => openAuth("login"); return; }
    const s = P.stats[me.player];
    if (!s) { sec.innerHTML = `<h2>My account</h2><p class="note">No games on the board yet for you.</p>`; return; }
    const ranked = P.rankList().filter(x => x.g >= P.minG()), rank = ranked.indexOf(s) + 1;
    const byRating = Object.values(P.stats).sort((a, b) => b.rating - a.rating).indexOf(s) + 1;
    const opps = Object.entries(s.h2h).map(([n, h]) => ({ n, ...h, share: h.w / (h.w + h.l) }));
    const best = opps.slice().sort((a, b) => b.share - a.share || b.w - a.w)[0];
    const worst = opps.slice().sort((a, b) => a.share - b.share || b.l - a.l)[0];
    const mine = Object.values(comments).flat().filter(c => c.user_id == me.uid).length;
    const k = (v, t) => `<div><b>${P.esc(v)}</b><span>${P.esc(t)}</span></div>`;
    sec.innerHTML = `<h2>Profile · ${P.esc(me.player)}</h2>
      <div class="kpis">${k(rank ? "#" + rank : "–", rank ? "on win %" : "not ranked yet")}${k(Math.round(s.pct * 100) + "%", `${s.w}–${s.l} from ${s.g} games`)}${k(Math.round(s.rating), `rating, #${byRating}`)}${k(s.streak || "–", "current streak")}${k(mine, "comments")}</div>
      ${(() => { const ti = P.tierInfo(me.player); return ti ? `<p class="note">Rank: <b>${ti.t.n}</b>. ${ti.next ? `${ti.toNext} points to ${ti.next.n}` : "You're at the top rank"}${ti.toDrop != null ? `, ${ti.toDrop} points above dropping to ${P.TIERS[ti.i - 1].n}` : ""}.${ti.streak >= 2 ? ` ${ti.streak} wins in a row.` : ""}</p>` : ""; })()}
      <p class="note">${best ? `Best record against <b>${P.esc(P.nameOf(best.n))}</b> (${best.w}–${best.l}).` : ""} ${worst && worst !== best ? `Toughest opponent: <b>${P.esc(P.nameOf(worst.n))}</b> (${worst.w}–${worst.l}).` : ""}</p>
      <details><summary class="linkbtn">Change password</summary>
        <form id="pwForm" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          <input type="password" id="pwOld" placeholder="Current password" autocomplete="current-password" required>
          <input type="password" id="pwNew" placeholder="New password (6+ characters)" autocomplete="new-password" minlength="6" required>
          <button class="btn" type="submit">Change</button>
        </form><p class="msg" id="pwMsg" role="status"></p></details>`;
    $("pwForm").onsubmit = async e => {
      e.preventDefault();
      try {
        const { error: e1 } = await sb.auth.signInWithPassword({ email: emailFor(me.player), password: $("pwOld").value });
        if (e1) throw { code: "credential" };
        const { error: e2 } = await sb.auth.updateUser({ password: $("pwNew").value });
        if (e2) throw e2;
        say($("pwMsg"), "Password changed."); e.target.reset();
      } catch (err) { say($("pwMsg"), (err?.code || "").includes("credential") ? "Current password is wrong." : "Couldn't change it. Use 6+ characters.", 1); }
    };
  }

  // ---------- comments on each game ----------
  function renderComments() {
    const P = window.pool; if (!P) return;
    document.querySelectorAll("#recent li[data-g]").forEach(li => {
      const g = +li.dataset.g, list = comments[g] || [], th = li.querySelector(".thread"), cm = li.querySelector(".cm");
      cm.innerHTML = `<button type="button" aria-expanded="${open.has(g)}">${list.length ? `Comments (${list.length})` : "Comment"}</button>`;
      cm.firstChild.onclick = () => { open.has(g) ? open.delete(g) : open.add(g); removing.delete(g); renderComments(); };
      if (li.dataset.web) {
        const rb = document.createElement("button"); rb.type = "button"; rb.textContent = "Remove";
        rb.onclick = () => { removing.has(g) ? removing.delete(g) : removing.add(g); open.delete(g); renderComments(); };
        cm.appendChild(rb);
      }
      th.hidden = !open.has(g) && !removing.has(g);
      if (th.hidden) return;
      if (removing.has(g)) {
        th.innerHTML = `<form class="inline"><input type="password" placeholder="Entry password" aria-label="Entry password" required autocomplete="off"><button class="btn" type="submit">Remove game #${g}</button><button class="btn ghost" type="button">Cancel</button></form><p class="msg" role="status"></p>`;
        const f = th.querySelector("form"), inp = f.querySelector("input");
        inp.value = savedPw();
        f.querySelector(".ghost").onclick = () => { removing.delete(g); renderComments(); };
        f.onsubmit = async e => {
          e.preventDefault();
          const { error } = await sb.rpc("delete_game", { p_password: inp.value, p_game_index: g });
          if (error) return say(th.querySelector(".msg"), /password/i.test(error.message) ? "Wrong password." : "Couldn't remove it: " + error.message, 1);
          removing.delete(g); await loadWebGames();
        };
        return;
      }
      th.innerHTML = (list.length ? list.map(c => `<p><span class="who">${P.esc(P.nameOf(c.player))}</span> ${P.esc(c.body)}
          <span class="meta">· ${c.at ? P.esc(c.at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })) : "now"}</span>
          ${me && c.user_id == me.uid ? `<button class="linkbtn" data-del="${P.esc(c.id)}" type="button">Delete</button>` : ""}</p>`).join("")
        : `<p class="meta">No comments yet.</p>`) +
        (me ? `<form><input maxlength="500" placeholder="How was this game?" aria-label="Your comment" required><button class="btn" type="submit">Post</button></form><p class="msg" role="status"></p>`
            : `<p class="meta">Log in to comment.</p>`);
      th.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => { await sb.from("comments").delete().eq("id", +b.dataset.del); loadComments(); });
      const f = th.querySelector("form");
      if (f) f.onsubmit = async e => {
        e.preventDefault();
        const inp = f.querySelector("input"), text = inp.value.trim(), btn = f.querySelector("button");
        if (!text) return;
        btn.disabled = true;
        try { const { error } = await sb.from("comments").insert({ game: g, player: me.player, body: text }); if (error) throw error; inp.value = ""; await loadComments(); }
        catch (err) { say(th.querySelector(".msg"), "Couldn't post that. Try again.", 1); }
        btn.disabled = false;
      };
    });
  }

  async function loadComments() {
    const { data, error } = await sb.from("comments").select("id,game,user_id,player,body,created_at").order("created_at");
    if (error) return console.error("Comments:", error);
    comments = {};
    data.forEach(c => (comments[c.game] ||= []).push({ ...c, at: new Date(c.created_at) }));
    renderComments(); renderAccount();
  }
  async function loadMe(u) {
    me = null;
    if (u) { const { data } = await sb.from("profiles").select("player").eq("id", u.id).maybeSingle(); if (data) me = { uid: u.id, player: data.player }; }
    refresh();
  }
  // ---------- games logged on the site ----------
  let pendingWeb = null;
  async function loadWebGames() {
    const { data, error } = await sb.from("games").select("game_index,played_on,player1,player2,winner,reason").order("game_index");
    if (error) return console.error("Games:", error);
    if (window.pool?.setWebGames) window.pool.setWebGames(data); else pendingWeb = data;
  }
  document.addEventListener("pool:ready", () => { if (pendingWeb) { const d = pendingWeb; pendingWeb = null; window.pool.setWebGames(d); } else renderLog(); });

  const REASONS = ["Natural Win", "Potted Black Early", "Foul on Black", "Conceded"];
  const NEW = "__new_player__";
  const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  let lg = { date: today(), p1: "", p2: "", n1: "", n2: "", win: 0, reason: REASONS[0] };
  $("logOff").hidden = true;
  function renderLog(force) {
    const P = window.pool; if (!P) return;
    if (!force && document.activeElement && $("logBox").contains(document.activeElement)) return; // don't rebuild while someone is typing
    const names = P.P.map(p => p.name), e = P.esc;
    const opts = sel => `<option value="">Choose…</option>${names.map(n => `<option ${n == sel ? "selected" : ""}>${e(n)}</option>`).join("")}<option value="${NEW}" ${sel == NEW ? "selected" : ""}>+ New player</option>`;
    const nm = k => lg[k] == NEW ? lg["n" + k[1]].trim() : lg[k];
    const a = nm("p1"), b = nm("p2");
    $("logBox").innerHTML = `<form class="logf" id="logForm">
      <div><label for="lgDate">Date</label><input type="date" id="lgDate" value="${e(lg.date)}" required></div>
      <div><label for="lgP1">Player 1</label><select id="lgP1">${opts(lg.p1)}</select>${lg.p1 == NEW ? `<input id="lgN1" placeholder="Full name" value="${e(lg.n1)}" style="margin-top:6px">` : ""}</div>
      <div><label for="lgP2">Player 2</label><select id="lgP2">${opts(lg.p2)}</select>${lg.p2 == NEW ? `<input id="lgN2" placeholder="Full name" value="${e(lg.n2)}" style="margin-top:6px">` : ""}</div>
      <div><label for="lgReason">How it ended</label><select id="lgReason">${REASONS.map(r => `<option ${r == lg.reason ? "selected" : ""}>${r}</option>`).join("")}</select></div>
      <div style="grid-column:1/-1"><label>Winner</label><div class="wins">${[a || "Player 1", b || "Player 2"].map((n, i) => `<button type="button" class="chip" data-w="${i + 1}" aria-pressed="${lg.win == i + 1}">${e(n)}</button>`).join("")}</div></div>
      <div><label for="lgPw">Entry password</label><input type="password" id="lgPw" autocomplete="off" required></div>
      <div><label style="display:flex;gap:8px;align-items:center;text-transform:none;letter-spacing:0;font-family:Barlow"><input type="checkbox" id="lgRem" style="min-height:0;width:18px;height:18px"> Remember on this device</label>
        <button class="btn" type="submit" id="lgGo" style="width:100%">Log game</button></div>
    </form><p class="msg" id="lgMsg" role="status"></p>`;
    $("lgPw").value = savedPw(); $("lgRem").checked = !!savedPw();
    $("lgDate").onchange = ev => lg.date = ev.target.value;
    const keepPw = fn => ev => { const pw = $("lgPw").value, rem = $("lgRem").checked, id = ev.target.id; fn(ev); renderLog(true); $("lgPw").value = pw; $("lgRem").checked = rem;
      const n = id == "lgP1" ? $("lgN1") : $("lgN2"); (ev.target.value == NEW && n ? n : $(id))?.focus(); };
    $("lgP1").onchange = keepPw(ev => { lg.p1 = ev.target.value; lg.win = 0; });
    $("lgP2").onchange = keepPw(ev => { lg.p2 = ev.target.value; lg.win = 0; });
    const winLabel = k => { const btn = $("logBox").querySelector(`[data-w="${k}"]`); if (btn) btn.textContent = nm("p" + k) || "Player " + k; };
    if ($("lgN1")) $("lgN1").oninput = ev => { lg.n1 = ev.target.value; winLabel(1); };
    if ($("lgN2")) $("lgN2").oninput = ev => { lg.n2 = ev.target.value; winLabel(2); };
    $("lgReason").onchange = ev => lg.reason = ev.target.value;
    $("logBox").querySelectorAll("[data-w]").forEach(btn => btn.onclick = () => { lg.win = +btn.dataset.w; const pw = $("lgPw").value, rem = $("lgRem").checked; renderLog(true); $("lgPw").value = pw; $("lgRem").checked = rem; $("logBox").querySelector(`[data-w="${lg.win}"]`)?.focus(); });
    $("logForm").onsubmit = async ev => {
      ev.preventDefault();
      const a = nm("p1"), b = nm("p2"), pw = $("lgPw").value, msg = $("lgMsg");
      if (!a || !b) return say(msg, "Pick both players.", 1);
      if (a.toLowerCase() == b.toLowerCase()) return say(msg, "A player can't play themselves.", 1);
      if (!lg.win) return say(msg, "Pick who won.", 1);
      $("lgGo").disabled = true;
      const { data, error } = await sb.rpc("add_game", { p_password: pw, p_played_on: lg.date || today(), p_player1: a, p_player2: b, p_winner: lg.win == 1 ? a : b, p_reason: lg.reason, p_min_index: P.csvMax() + 1 });
      $("lgGo").disabled = false;
      if (error) return say(msg, /password/i.test(error.message) ? "Wrong entry password." : "Couldn't log it: " + error.message, 1);
      try { $("lgRem").checked ? localStorage.setItem("poolEntryPw", pw) : localStorage.removeItem("poolEntryPw"); } catch (e) {}
      const winner = lg.win == 1 ? a : b, loser = lg.win == 1 ? b : a;
      lg = { ...lg, p1: "", p2: "", n1: "", n2: "", win: 0, reason: REASONS[0] };
      document.activeElement?.blur();
      await loadWebGames();
      say($("lgMsg"), `Logged game #${data}: ${winner} beat ${loser}.`); $("lgMsg").classList.add("ok");
    };
  }
  loadWebGames();

  sb.auth.onAuthStateChange((ev, session) => { if (ev == "INITIAL_SESSION" || ev == "SIGNED_IN" || ev == "SIGNED_OUT") setTimeout(() => loadMe(session?.user), 0); });
  loadComments();
  setInterval(() => { if (!document.hidden) { loadComments(); if (!$("logBox").contains(document.activeElement)) loadWebGames(); } }, 60000);

  function refresh() { renderBar(); renderAccount(); renderComments(); renderLog(); }
  document.addEventListener("pool:ready", refresh);
  document.addEventListener("pool:games", renderComments);
  refresh();
}
