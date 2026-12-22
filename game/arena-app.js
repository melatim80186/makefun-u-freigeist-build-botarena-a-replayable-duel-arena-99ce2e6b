// BotArena app: Arena live duel, Replay, Leaderboard, Version comparison, Developer.
// Every screen is driven by the real duel engine; URL params (screen, seed, a, b, step)
// select a deterministic state so screenshots are real renders of the running app.
(function () {
  "use strict";
  var E = window.BotArenaEngine, B = window.BotArenaBots;
  var params = new URLSearchParams(location.search);
  var LEAGUE_SEEDS = []; for (var i = 1; i <= 16; i++) LEAGUE_SEEDS.push("league-" + i);
  var COMPARE_SEEDS = []; for (var j = 1; j <= 8; j++) COMPARE_SEEDS.push("versus-" + j);

  var state = {
    screen: params.get("screen") || "arena",
    seed: params.get("seed") || "arena-29",
    botAId: params.get("a") || "taktik-v2",
    botBId: params.get("b") || "zufall-fix",
    step: Math.max(0, Math.min(60, parseInt(params.get("step") || "16", 10) || 0)),
    playing: false, timer: null, importedLog: null
  };
  var screenEl = document.getElementById("screen");

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function botOptions(selected) {
    return B.REFERENCE_BOTS.map(function (b) {
      return '<option value="' + b.id + '"' + (b.id === selected ? " selected" : "") + ">" + b.name + "</option>";
    }).join("");
  }
  function currentLog() {
    if (state.importedLog) return state.importedLog;
    return E.runDuel(state.seed, B.botById(state.botAId), B.botById(state.botBId));
  }
  // Combined running totals for the two named bots after `step` resolutions.
  function runningTotals(log, step) {
    var steps = E.duelSteps(log), a = 0, b = 0;
    for (var k = 0; k < step && k < steps.length; k++) {
      var r = steps[k];
      if (!r.winnerSeat) continue;
      var winnerIsBotA = (r.leg === 1 && r.winnerSeat === "A") || (r.leg === 2 && r.winnerSeat === "B");
      if (winnerIsBotA) a += r.profit; else b += r.profit;
    }
    return { a: a, b: b };
  }
  function seedBanner(log) {
    return '<div class="seed-banner"><span><span class="lbl">SEED&nbsp;</span><span class="seed">' + esc(log.seed) +
      '</span></span><span><span class="lbl">DUEL-LOG HASH&nbsp;</span><span class="hash">#' + log.hash + "</span></span></div>";
  }
  function controlsHtml(withStep) {
    return '<div class="controls">' +
      '<label>Bot A <select id="sel-a">' + botOptions(state.botAId) + "</select></label>" +
      '<label>Bot B <select id="sel-b">' + botOptions(state.botBId) + "</select></label>" +
      '<label>Seed <input type="text" id="in-seed" value="' + esc(state.seed) + '"></label>' +
      '<button class="btn primary" id="btn-load">▶ Load duel</button>' +
      (withStep
        ? '<button class="btn" id="btn-back">⏮ Step back</button>' +
          '<button class="btn" id="btn-play">' + (state.playing ? "⏸ Pause" : "▶ Play") + "</button>" +
          '<button class="btn" id="btn-fwd">Step forward ⏭</button>' +
          '<button class="btn" id="btn-restart">↺ Restart</button>'
        : "") +
      "</div>";
  }
  function bindControls() {
    var load = document.getElementById("btn-load");
    if (load) load.onclick = function () {
      state.botAId = document.getElementById("sel-a").value;
      state.botBId = document.getElementById("sel-b").value;
      state.seed = document.getElementById("in-seed").value.trim() || "arena-42";
      state.importedLog = null; state.step = 0; stopPlay(); render();
    };
    var back = document.getElementById("btn-back"), fwd = document.getElementById("btn-fwd"),
        play = document.getElementById("btn-play"), restart = document.getElementById("btn-restart");
    if (back) back.onclick = function () { stopPlay(); state.step = Math.max(0, state.step - 1); render(); };
    if (fwd) fwd.onclick = function () { stopPlay(); state.step = Math.min(60, state.step + 1); render(); };
    if (restart) restart.onclick = function () { stopPlay(); state.step = 0; render(); };
    if (play) play.onclick = function () { state.playing ? stopPlay() : startPlay(); render(); };
  }
  function startPlay() {
    if (state.step >= 60) state.step = 0;
    state.playing = true;
    state.timer = setInterval(function () {
      state.step++;
      if (state.step >= 60) stopPlay();
      render();
    }, 900);
  }
  function stopPlay() { state.playing = false; if (state.timer) clearInterval(state.timer); state.timer = null; }

  function botCardHtml(bot, seat, row, capacityLeft, legScore, combined) {
    var isSeatA = seat === "A";
    var bid = row ? (isSeatA ? row.bidA : row.bidB) : null;
    var valid = row ? (isSeatA ? row.validA : row.validB) : false;
    var won = row && row.winnerSeat === seat;
    var bidHtml = !row ? '<div class="bid-num">–</div>'
      : bid === null ? '<div class="bid-num pass">PASS</div>'
      : '<div class="bid-num' + (valid ? "" : " invalid") + '">' + bid + "</div>";
    var profit = won ? "WINS ORDER · +" + row.profit + " pts (bid " + bid + " − cost " + row.cost + ")"
      : row && bid !== null && !valid ? "invalid bid = pass"
      : row && row.winnerSeat ? "loses this order · spends nothing" : "&nbsp;";
    return '<section class="bot-card' + (won ? " winner" : row && row.winnerSeat ? " loser" : "") + '">' +
      '<div class="seat-tag">SEAT ' + seat + (isSeatA ? " · TIE-BREAK PRIORITY" : "") + "</div>" +
      '<div class="bot-name" style="color:' + bot.color + '">' + bot.name + "</div>" +
      '<div class="bot-strategy">' + bot.strategy + "</div>" +
      '<div class="bid-reveal"><div class="bid-lbl">SEALED BID REVEALED</div>' + bidHtml + "</div>" +
      '<div class="profit-tag">' + profit + "</div>" +
      '<div class="cap-row"><span class="cap-lbl">CAPACITY LEFT</span>' +
      '<div class="cap-bar"><div class="cap-fill" style="width:' + (capacityLeft / 24 * 100) +
      "%;background:" + bot.color + '"></div></div>' +
      '<span class="cap-num">' + capacityLeft + " / 24</span></div>" +
      '<div class="score-row"><span class="score-lbl">LEG SCORE ' + legScore + '</span>' +
      '<span class="score-num">' + combined + '</span><span class="score-lbl">COMBINED</span></div>' +
      "</section>";
  }

  function duelStageHtml(log, step) {
    var steps = E.duelSteps(log);
    var row = step > 0 ? steps[step - 1] : null;
    var leg = row ? row.leg : 1;
    var botSeatA = leg === 1 ? B.botById(log.botA) : B.botById(log.botB);
    var botSeatB = leg === 1 ? B.botById(log.botB) : B.botById(log.botA);
    // Imported logs may name bots we do not ship; fall back to log names.
    if (botSeatA.id !== (leg === 1 ? log.botA : log.botB)) botSeatA = { name: leg === 1 ? log.botAName : log.botBName, color: "#38b6ff", strategy: "Imported duel log." };
    if (botSeatB.id !== (leg === 1 ? log.botB : log.botA)) botSeatB = { name: leg === 1 ? log.botBName : log.botAName, color: "#b78bff", strategy: "Imported duel log." };
    var totals = runningTotals(log, step);
    var combinedA = leg === 1 ? totals.a : totals.b;
    var combinedB = leg === 1 ? totals.b : totals.a;
    var order = row || log.orders[0];
    var units = ""; for (var u = 0; u < order.size; u++) units += "▮";
    var progress = steps.map(function (r, idx) {
      var cls = idx < step ? (r.winnerSeat === "A" ? "done-a" : r.winnerSeat === "B" ? "done-b" : "done-none") : "";
      if (idx === step - 1) cls += " now";
      if (idx === 30) cls += " legbreak";
      return '<i class="' + cls + '"></i>';
    }).join("");
    var history = steps.slice(Math.max(0, step - 8), step).map(function (r) {
      var w = r.winnerSeat === "A" ? (r.leg === 1 ? log.botAName : log.botBName)
        : r.winnerSeat === "B" ? (r.leg === 1 ? log.botBName : log.botAName) : "nobody";
      return '<div class="h">L' + r.leg + " #" + (r.orderIndex + 1) + "<br><b>" + esc(w) +
        (r.winnerSeat ? " +" + r.profit : "") + "</b><br>" + r.size + "u · ceil " + r.ceiling + "</div>";
    }).join("");
    return '<div class="stage">' +
      botCardHtml(botSeatA, "A", row, row ? row.capacityAfterA : 24, row ? row.scoreAfterA : 0, combinedA) +
      '<section class="order-card"><div class="leg">' +
        (leg === 1 ? "LEG 1 OF 2" : "LEG 2 OF 2 · SEATS SWAPPED") + "</div>" +
        '<div class="ord">Order ' + ((row ? row.orderIndex : order.index) + 1) + " / 30</div>" +
        '<div class="units">' + units + "</div>" +
        '<div class="order-grid">' +
        '<div class="cell"><div class="v">' + order.size + '</div><div class="k">SIZE (UNITS)</div></div>' +
        '<div class="cell"><div class="v">' + order.ceiling + '</div><div class="k">CEILING (PTS)</div></div>' +
        '<div class="cell"><div class="v">' + order.cost + '</div><div class="k">COST 3×SIZE</div></div>' +
        "</div>" +
        '<div class="muted" style="font-size:15px;margin-top:8px">Resolution ' + step +
        " / 60 · valid bid: " + order.cost + " &lt; bid ≤ " + order.ceiling + "</div></section>" +
      botCardHtml(botSeatB, "B", row, row ? row.capacityAfterB : 24, row ? row.scoreAfterB : 0, combinedB) +
      "</div>" +
      (row ? '<div class="why-banner' + (row.winnerSeat ? "" : " nobody") + '">⚖ ' + esc(row.why) + "</div>" : "") +
      '<div class="progress">' + progress + "</div>" +
      (history ? '<div class="history">' + history + "</div>" : "") +
      (step >= 60 ? '<div class="final-banner">🏁 ' + esc(log.result) + " · hash #" + log.hash + "</div>" : "");
  }

  function renderArena() {
    var log = currentLog();
    screenEl.innerHTML = controlsHtml(true) +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
      seedBanner(log) +
      '<div class="muted" style="font-size:16px;font-weight:700">Same seed + same bots = same log · hash proves it</div></div>' +
      duelStageHtml(log, state.step);
    bindControls();
  }

  // Replay: reopen a finished duel from its seed, step order by order, why it was won/lost.
  function renderReplay() {
    var log = currentLog();
    var steps = E.duelSteps(log);
    var step = Math.max(1, state.step);
    var row = steps[step - 1];
    var totals = runningTotals(log, step);
    var nameA = row.leg === 1 ? log.botAName : log.botBName;
    var nameB = row.leg === 1 ? log.botBName : log.botAName;
    var from = Math.max(0, Math.min(step - 5, 60 - 10));
    var rows = steps.slice(from, from + 10).map(function (r, idx) {
      var n = from + idx + 1;
      var w = r.winnerSeat === "A" ? (r.leg === 1 ? log.botAName : log.botBName)
        : r.winnerSeat === "B" ? (r.leg === 1 ? log.botBName : log.botAName) : "— nobody";
      return '<tr class="' + (n === step ? "current" : "") + '"><td>L' + r.leg + " #" + (r.orderIndex + 1) +
        "</td><td>" + r.size + "u</td><td>ceil " + r.ceiling + "</td><td>cost " + r.cost + "</td><td>" +
        (r.bidA === null ? "PASS" : r.bidA) + "</td><td>" + (r.bidB === null ? "PASS" : r.bidB) +
        "</td><td>" + esc(w) + (r.winnerSeat ? " +" + r.profit : "") + "</td></tr>";
    }).join("");
    screenEl.innerHTML = controlsHtml(true) +
      '<div class="replay-head"><div class="replay-seed"><span class="lbl">REPLAY · SEED + DUEL-LOG HASH</span>' +
      esc(log.seed) + ' <span class="hash">#' + log.hash + "</span></div>" +
      '<div style="text-align:right"><div class="big">' + esc(log.botAName) + " " + totals.a + " – " + totals.b +
      " " + esc(log.botBName) + '</div><div class="muted" style="font-size:16px">combined after resolution ' +
      step + " / 60 · final: " + esc(log.result) + "</div></div></div>" +
      '<div class="replay-grid"><section class="panel"><h3>' +
      (row.leg === 1 ? "LEG 1" : "LEG 2 · SEATS SWAPPED") + " · ORDER " + (row.orderIndex + 1) + " / 30</h3>" +
      '<div class="why-big">⚖ ' + esc(row.why) + "</div>" +
      '<div style="margin-top:10px">' +
      '<div class="kv"><span>Order</span><b>' + row.size + " units · ceiling " + row.ceiling + " · cost " + row.cost + "</b></div>" +
      '<div class="kv"><span>Seat A · ' + esc(nameA) + '</span><b>' + (row.bidA === null ? "PASS" : "bid " + row.bidA) +
      " · capacity " + row.capacityBeforeA + " → " + row.capacityAfterA + "</b></div>" +
      '<div class="kv"><span>Seat B · ' + esc(nameB) + '</span><b>' + (row.bidB === null ? "PASS" : "bid " + row.bidB) +
      " · capacity " + row.capacityBeforeB + " → " + row.capacityAfterB + "</b></div>" +
      '<div class="kv"><span>Profit</span><b>' + (row.winnerSeat ? "+" + row.profit + " pts (bid − cost)" : "0 — nobody") + "</b></div>" +
      '<div class="kv"><span>Leg score</span><b>' + row.scoreAfterA + " – " + row.scoreAfterB + "</b></div>" +
      "</div>" +
      '<p class="muted" style="margin-top:10px;font-size:15.5px">Re-running seed <b>' + esc(log.seed) +
      "</b> with these bots reproduces this exact log — hash <b>#" + log.hash + "</b> every time.</p></section>" +
      '<section class="panel"><h3>EVERY ORDER · BIDS, WINNER, PROFIT</h3><table>' +
      "<tr><th>ORDER</th><th>SIZE</th><th>CEILING</th><th>COST</th><th>SEAT A BID</th><th>SEAT B BID</th><th>WINNER</th></tr>" +
      rows + "</table></section></div>";
    bindControls();
  }

  // Leaderboard: round-robin, every pair in both seat orders, 16 seeds per pairing.
  function renderLeaderboard() {
    var table = E.runLeaderboard(B.REFERENCE_BOTS, LEAGUE_SEEDS);
    var maxPts = table[0].points;
    var rows = table.map(function (r, idx) {
      var bot = B.botById(r.id);
      return '<tr><td class="rank">' + (idx + 1) + '</td><td><span class="dot" style="background:' + bot.color +
        '"></span>' + r.name + '</td><td>' + r.played + "</td><td>" + r.wins + "</td><td>" + r.draws +
        "</td><td>" + r.losses + '</td><td><div class="pts-bar"><div class="pts-fill" style="width:' +
        (r.points / maxPts * 100) + '%"></div></div></td><td>' + r.points + "</td><td>" +
        r.averageScore.toFixed(1) + "</td></tr>";
    }).join("");
    screenEl.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">' +
      '<h2 style="font-size:31px">🏆 Round-robin leaderboard</h2>' +
      '<div class="muted" style="font-size:16.5px;font-weight:700">Every pair, both seat orders · ' +
      LEAGUE_SEEDS.length + " seeds per pairing · 480 duels · 3 pts win / 1 pt draw</div></div>" +
      '<section class="panel"><table class="lb-table">' +
      "<tr><th>#</th><th>BOT</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th><th>LEAGUE POINTS</th><th>PTS</th><th>AVG SCORE</th></tr>" +
      rows + "</table></section>" +
      '<div class="bot-list">' + B.REFERENCE_BOTS.map(function (b) {
        return '<section class="panel"><div class="bot-name" style="color:' + b.color + '">' + b.name +
          '</div><div class="muted" style="font-size:15.5px">' + b.strategy + "</div></section>";
      }).join("") + "</div>" +
      '<p class="muted" style="margin-top:10px;font-size:16px">Lesson of the league: Sprint wins the most orders ' +
      "at +1 pt each and still finishes last — in BotArena, margin beats volume.</p>";
  }

  // Version comparison: Taktik v1 vs v2, same three opponents, same seeds, changed orders listed.
  function renderCompare() {
    var v1 = B.botById("taktik-v1"), v2 = B.botById("taktik-v2");
    var opponents = [B.botById("sprint"), B.botById("marge"), B.botById("banker")];
    var results = E.compareBotVersions(v1, v2, opponents, COMPARE_SEEDS);
    var cards = results.map(function (c) {
      return '<section class="panel"><h3>VS ' + c.opponent.name.toUpperCase() + " · " + c.seeds + " SEEDS</h3>" +
        '<div style="display:flex;justify-content:space-between;align-items:baseline">' +
        '<span style="font-size:19px">v1 <b>' + c.v1Score + '</b></span>' +
        '<span class="big ' + (c.scoreDiff >= 0 ? "diff-pos" : "diff-neg") + '" style="font-size:38px">' +
        (c.scoreDiff >= 0 ? "+" : "") + c.scoreDiff + "</span>" +
        '<span style="font-size:19px">v2 <b>' + c.v2Score + "</b></span></div>" +
        '<div class="muted" style="font-size:15px;margin-top:4px">' + c.changedOrders.length +
        " orders changed · opponent scored " + c.oppVsV1 + " vs v1, " + c.oppVsV2 + " vs v2</div></section>";
    }).join("");
    var changed = [];
    results.forEach(function (c) { changed = changed.concat(c.changedOrders.slice(0, 2)); });
    var rows = changed.map(function (c) {
      return "<tr><td>" + esc(c.seed) + " L" + c.leg + " #" + c.order + "</td><td>" + c.opponent +
        "</td><td>" + c.size + "u · ceil " + c.ceiling + "</td><td>" + (c.v1Bid === null ? "PASS" : c.v1Bid) +
        " → " + c.v1Outcome + "</td><td>" + (c.v2Bid === null ? "PASS" : c.v2Bid) + " → " + c.v2Outcome + "</td></tr>";
    }).join("");
    screenEl.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">' +
      '<h2 style="font-size:30px">⇄ Taktik v1 → v2: same opponents, same seeds</h2>' +
      '<div class="muted" style="font-size:16.5px;font-weight:700">v2 = scarcity-aware pricing + skips low density when tight</div></div>' +
      '<div class="compare-cards">' + cards + "</div>" +
      '<section class="panel"><h3>ORDERS WHERE THE RESULT CHANGED (SAMPLE OF ' +
      results.reduce(function (n, c) { return n + c.changedOrders.length; }, 0) + ')</h3><table class="compact">' +
      "<tr><th>SEED · LEG · ORDER</th><th>OPPONENT</th><th>ORDER</th><th>v1 BID → OUTCOME</th><th>v2 BID → OUTCOME</th></tr>" +
      rows + "</table></section>" + developerStripHtml();
    bindDeveloperStrip();
  }

  function developerStripHtml(hideInterface) {
    return '<div class="dev-strip"' + (hideInterface ? ' style="grid-template-columns:1fr"' : "") + ">" +
      (hideInterface ? "" : '<section class="panel"><h3>{ } DEVELOPER · BOT INTERFACE</h3>' +
      '<pre class="code">' + esc(B.BOT_INTERFACE_DOC) + "</pre></section>") +
      '<section class="panel"><h3>DUEL-LOG JSON · EXPORT / IMPORT</h3>' +
      '<p class="muted" style="font-size:15.5px;margin-bottom:8px">Export the full duel log (seed, bots, both legs, ' +
      "every bid, hash) or import one to load it into Replay.</p>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btn primary" id="btn-export">⬇ Export JSON</button>' +
      '<button class="btn" id="btn-copy">⧉ Copy</button>' +
      '<button class="btn" id="btn-import">⬆ Import → Replay</button></div>' +
      '<textarea id="io-json" placeholder="Paste a duel-log JSON here, then Import into Replay…" style="margin-top:8px"></textarea>' +
      '<div id="io-msg" class="muted" style="font-size:15px;margin-top:4px"></div></section></div>';
  }

  // Export / import of the full duel log JSON; importing loads the log into Replay.
  function exportDuelLogJson() { return JSON.stringify(currentLog(), null, 2); }
  function importDuelLogJson(text) {
    var log = JSON.parse(text);
    if (!log || !log.seed || !Array.isArray(log.legs) || log.legs.length !== 2) {
      throw new Error("Not a BotArena duel log (needs seed + two legs).");
    }
    log.hash = E.duelLogHash(log); // recompute: a tampered log shows a different hash
    state.importedLog = log; state.seed = log.seed;
    state.botAId = log.botA; state.botBId = log.botB; state.step = 1;
    return log;
  }
  function bindDeveloperStrip() {
    var exp = document.getElementById("btn-export"), copy = document.getElementById("btn-copy"),
        imp = document.getElementById("btn-import"), box = document.getElementById("io-json"),
        msg = document.getElementById("io-msg");
    if (!exp) return;
    exp.onclick = function () {
      var log = currentLog();
      var blob = new Blob([exportDuelLogJson()], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "botarena-" + log.seed + "-" + log.hash + ".json";
      a.click(); URL.revokeObjectURL(a.href);
      box.value = exportDuelLogJson();
      msg.textContent = "Exported duel " + log.seed + " #" + log.hash + " (" + log.result + ").";
    };
    copy.onclick = function () {
      box.value = exportDuelLogJson(); box.select();
      if (navigator.clipboard) navigator.clipboard.writeText(box.value);
      msg.textContent = "Duel-log JSON copied — paste it anywhere to replay this exact duel.";
    };
    imp.onclick = function () {
      try {
        var log = importDuelLogJson(box.value);
        state.screen = "replay"; render();
        return log;
      } catch (err) { msg.textContent = "Import failed: " + err.message; }
    };
  }

  // Developer page: bot interface, visible-state fields, export/import, reference bots.
  function renderDeveloper() {
    var fields = [
      ["size / ceiling / cost", "this order: units needed, max price, 3 × size"],
      ["capacityLeft / ordersLeft", "your remaining capacity; orders incl. this one"],
      ["seat / leg / orderIndex", "'A' or 'B' (A wins ties), leg 1 or 2, 0–29"],
      ["seed / score", "duel seed (derive deterministic randomness), your leg score"]
    ].map(function (f) {
      return '<div class="kv"><span><b>' + f[0] + '</b></span><span class="muted">' + f[1] + "</span></div>";
    }).join("");
    screenEl.innerHTML =
      '<h2 style="font-size:34px;margin-bottom:8px">{ } Developer — write a bot, replay any duel</h2>' +
      '<div class="dev-strip" style="margin-top:0"><section class="panel"><h3>BOT INTERFACE</h3>' +
      '<pre class="code">' + esc(B.BOT_INTERFACE_DOC) + "</pre>" +
      '<p class="muted" style="font-size:15.5px;margin-top:8px">Add your bot to <b>reference-bots.js</b> ' +
      "REFERENCE_BOTS with an id, name, strategy line and bid function — it appears in every screen. " +
      "Keep it deterministic: derive any randomness from the seed, never Math.random.</p></section>" +
      '<section class="panel"><h3>VISIBLE STATE FIELDS</h3>' + fields + "</section></div>" +
      developerStripHtml(true) +
      '<div class="bot-list">' + B.REFERENCE_BOTS.map(function (b) {
        return '<section class="panel"><div class="bot-name" style="color:' + b.color + '">' + b.name +
          '</div><div class="muted" style="font-size:15.5px">' + b.strategy + "</div></section>";
      }).join("") + "</div>";
    bindDeveloperStrip();
  }

  function render() {
    document.querySelectorAll("#tabs .tab").forEach(function (t) {
      t.classList.toggle("active", t.dataset.screen === state.screen);
    });
    var log = currentLog();
    document.getElementById("foot-hash").textContent =
      "seed " + log.seed + " · log #" + log.hash + " · " + log.result;
    if (state.screen === "replay") renderReplay();
    else if (state.screen === "leaderboard") renderLeaderboard();
    else if (state.screen === "compare") renderCompare();
    else if (state.screen === "developer") renderDeveloper();
    else renderArena();
  }
  document.querySelectorAll("#tabs .tab").forEach(function (t) {
    t.onclick = function () { stopPlay(); state.screen = t.dataset.screen; render(); };
  });
  render();
})();
