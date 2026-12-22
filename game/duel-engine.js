// BotArena duel engine: seeded orders, sealed-bid validation, seat-swap legs, duel-log hash.
// Rules: 30 orders (size 1-5, ceiling 8-28), 24 capacity per bot per leg, cost 3/unit,
// valid bid is an integer with cost < bid <= ceiling and capacityLeft >= size,
// lowest valid bid wins, equal bids go to Seat A (fixed seat priority, shown in the UI),
// winner spends capacity and earns bid - cost, no valid bid = order to nobody.
// The same 30-order sequence is played twice with seats swapped and fresh capacity.
(function (root) {
  "use strict";

  var ORDERS_PER_SEQUENCE = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;
  var MIN_SIZE = 1, MAX_SIZE = 5;
  var MIN_CEILING = 8, MAX_CEILING = 28;
  var TIE_BREAK_SEAT = "A"; // fixed seat priority on equal valid bids

  // Deterministic string seed -> 32-bit state (FNV-1a over the seed text).
  function hashSeedText(seed) {
    var h = 0x811c9dc5, s = String(seed);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  // Seeded PRNG (mulberry32): same seed always yields the same stream. No Math.random anywhere.
  function makeSeededRng(seed) {
    var state = hashSeedText(seed) || 0x9e3779b9;
    return function nextRandom() {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Generate the 30 delivery orders for a seed: size 1-5 units, ceiling 8-28 points.
  function generateOrders(seed) {
    var rng = makeSeededRng("orders:" + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_SEQUENCE; i++) {
      var size = MIN_SIZE + Math.floor(rng() * (MAX_SIZE - MIN_SIZE + 1));
      var ceiling = MIN_CEILING + Math.floor(rng() * (MAX_CEILING - MIN_CEILING + 1));
      orders.push({ index: i, size: size, ceiling: ceiling, cost: COST_PER_UNIT * size });
    }
    return orders;
  }

  // A bid counts only if it is an integer, above cost, at most the ceiling, and capacity covers size.
  function isValidBid(bid, order, capacityLeft) {
    return Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling && capacityLeft >= order.size;
  }

  // Why an order ended the way it did, in words the replay screen shows verbatim.
  function explainResolution(order, bidA, bidB, validA, validB) {
    if (!validA && !validB) return "No valid bid — order goes to nobody";
    if (validA && !validB) return "Only Seat A bid validly — Seat A wins";
    if (!validA && validB) return "Only Seat B bid validly — Seat B wins";
    if (bidA < bidB) return "Seat A bid lower (" + bidA + " < " + bidB + ") — lowest valid bid wins";
    if (bidB < bidA) return "Seat B bid lower (" + bidB + " < " + bidA + ") — lowest valid bid wins";
    return "Equal bids " + bidA + " = " + bidB + " — tie-break: Seat A priority";
  }

  // Resolve one sealed-bid order between Seat A and Seat B. Invalid or absent bids are passes.
  function resolveOrder(order, bidA, bidB, capacityA, capacityB) {
    var validA = isValidBid(bidA, order, capacityA);
    var validB = isValidBid(bidB, order, capacityB);
    var winnerSeat = null;
    if (validA && validB) winnerSeat = bidA <= bidB ? "A" : "B"; // equal bids: Seat A priority
    else if (validA) winnerSeat = "A";
    else if (validB) winnerSeat = "B";
    var winBid = winnerSeat === "A" ? bidA : winnerSeat === "B" ? bidB : null;
    return {
      orderIndex: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bidA: validA || Number.isInteger(bidA) ? bidA : null,
      bidB: validB || Number.isInteger(bidB) ? bidB : null,
      validA: validA, validB: validB, winnerSeat: winnerSeat,
      profit: winnerSeat ? winBid - order.cost : 0,
      why: explainResolution(order, bidA, bidB, validA, validB)
    };
  }

  // Visible state handed to a bot: everything it may see, nothing about the rival's hidden bid.
  function visibleStateForBot(order, seat, capacityLeft, score, seed, leg, ordersLeft) {
    return {
      size: order.size, ceiling: order.ceiling, cost: order.cost,
      capacityLeft: capacityLeft, ordersLeft: ordersLeft, seat: seat,
      seed: seed, orderIndex: order.index, leg: leg, score: score,
      startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT
    };
  }

  // Play one leg: botSeatA in Seat A, botSeatB in Seat B, fresh 24 capacity each.
  function playLeg(orders, botSeatA, botSeatB, seed, leg) {
    var capA = START_CAPACITY, capB = START_CAPACITY, scoreA = 0, scoreB = 0;
    var rows = [];
    for (var i = 0; i < orders.length; i++) {
      var order = orders[i], ordersLeft = orders.length - i;
      var bidA = botSeatA.bid(visibleStateForBot(order, "A", capA, scoreA, seed, leg, ordersLeft));
      var bidB = botSeatB.bid(visibleStateForBot(order, "B", capB, scoreB, seed, leg, ordersLeft));
      var row = resolveOrder(order, bidA, bidB, capA, capB);
      row.leg = leg;
      row.botA = botSeatA.id; row.botB = botSeatB.id;
      row.capacityBeforeA = capA; row.capacityBeforeB = capB;
      if (row.winnerSeat === "A") { capA -= order.size; scoreA += row.profit; }
      if (row.winnerSeat === "B") { capB -= order.size; scoreB += row.profit; }
      row.capacityAfterA = capA; row.capacityAfterB = capB;
      row.scoreAfterA = scoreA; row.scoreAfterB = scoreB;
      rows.push(row);
    }
    return { leg: leg, botA: botSeatA.id, botB: botSeatB.id, rows: rows, scoreA: scoreA, scoreB: scoreB, capacityLeftA: capA, capacityLeftB: capB };
  }

  // Short duel-log hash (FNV-1a, 8 hex chars) over the canonical log text.
  function duelLogHash(log) {
    var text = canonicalLogText(log), h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ("0000000" + h.toString(16)).slice(-8);
  }

  function canonicalLogText(log) {
    var parts = ["seed=" + log.seed, "bots=" + log.botA + "vs" + log.botB];
    log.legs.forEach(function (leg) {
      leg.rows.forEach(function (r) {
        parts.push([leg.leg, r.orderIndex, r.size, r.ceiling, r.bidA, r.bidB, r.winnerSeat || "-", r.profit,
          r.capacityAfterA, r.capacityAfterB, r.scoreAfterA, r.scoreAfterB].join(","));
      });
    });
    parts.push("total=" + log.totalA + "-" + log.totalB);
    return parts.join("|");
  }

  // Run a full duel: same 30 orders twice, seats swapped in leg 2, higher combined total wins.
  function runDuel(seed, botA, botB) {
    var orders = generateOrders(seed);
    var leg1 = playLeg(orders, botA, botB, seed, 1);
    var leg2 = playLeg(orders, botB, botA, seed, 2); // seats swapped, identical order sequence
    var totalA = leg1.scoreA + leg2.scoreB; // botA sits in Seat B during leg 2
    var totalB = leg1.scoreB + leg2.scoreA;
    var log = {
      app: "BotArena", version: 1, seed: String(seed),
      botA: botA.id, botB: botB.id, botAName: botA.name, botBName: botB.name,
      tieBreak: "Seat A priority", ordersPerSequence: ORDERS_PER_SEQUENCE,
      startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT,
      orders: orders, legs: [leg1, leg2], totalA: totalA, totalB: totalB,
      winner: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null,
      result: totalA > totalB ? botA.name + " wins " + totalA + "–" + totalB
        : totalB > totalA ? botB.name + " wins " + totalB + "–" + totalA
        : "Draw " + totalA + "–" + totalB
    };
    log.hash = duelLogHash(log);
    return log;
  }

  // Flatten both legs into 60 steps for arena playback and replay stepping.
  function duelSteps(log) {
    var steps = [];
    log.legs.forEach(function (leg) { leg.rows.forEach(function (r) { steps.push(r); }); });
    return steps;
  }

  // Round-robin leaderboard: every pair, both seat orders, several seeds per pair.
  function runLeaderboard(bots, seeds) {
    var table = {};
    bots.forEach(function (b) {
      table[b.id] = { id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0 };
    });
    for (var i = 0; i < bots.length; i++) {
      for (var j = 0; j < bots.length; j++) {
        if (i === j) continue;
        seeds.forEach(function (seed) {
          var log = runDuel(seed, bots[i], bots[j]);
          var a = table[bots[i].id], b = table[bots[j].id];
          a.played++; b.played++;
          a.scoreSum += log.totalA; b.scoreSum += log.totalB;
          if (log.totalA > log.totalB) { a.wins++; b.losses++; a.points += 3; }
          else if (log.totalB > log.totalA) { b.wins++; a.losses++; b.points += 3; }
          else { a.draws++; b.draws++; a.points += 1; b.points += 1; }
        });
      }
    }
    return Object.keys(table).map(function (id) {
      var r = table[id];
      r.averageScore = r.played ? r.scoreSum / r.played : 0;
      return r;
    }).sort(function (x, y) {
      return y.points - x.points || y.wins - x.wins || y.averageScore - x.averageScore || (x.name < y.name ? -1 : 1);
    });
  }

  // Version comparison: two versions vs the same opponents on the same seeds; list changed orders.
  function compareBotVersions(botV1, botV2, opponents, seeds) {
    return opponents.map(function (opp) {
      var v1Score = 0, v2Score = 0, oppVsV1 = 0, oppVsV2 = 0, changed = [];
      seeds.forEach(function (seed) {
        var log1 = runDuel(seed, botV1, opp);
        var log2 = runDuel(seed, botV2, opp);
        v1Score += log1.totalA; oppVsV1 += log1.totalB;
        v2Score += log2.totalA; oppVsV2 += log2.totalB;
        var steps1 = duelSteps(log1), steps2 = duelSteps(log2);
        for (var k = 0; k < steps1.length; k++) {
          var r1 = steps1[k], r2 = steps2[k];
          // Outcome from the version bot's point of view (it is Seat A in leg 1, Seat B in leg 2).
          var seat = r1.leg === 1 ? "A" : "B";
          var out1 = r1.winnerSeat === seat ? "won +" + r1.profit : r1.winnerSeat ? "lost" : "nobody";
          var out2 = r2.winnerSeat === seat ? "won +" + r2.profit : r2.winnerSeat ? "lost" : "nobody";
          var bid1 = seat === "A" ? r1.bidA : r1.bidB;
          var bid2 = seat === "A" ? r2.bidA : r2.bidB;
          if (out1 !== out2 || bid1 !== bid2) {
            changed.push({
              seed: seed, leg: r1.leg, order: r1.orderIndex + 1, size: r1.size, ceiling: r1.ceiling,
              opponent: opp.name, v1Bid: bid1, v2Bid: bid2, v1Outcome: out1, v2Outcome: out2
            });
          }
        }
      });
      return {
        opponent: opp, seeds: seeds.length, v1Score: v1Score, v2Score: v2Score,
        oppVsV1: oppVsV1, oppVsV2: oppVsV2, scoreDiff: v2Score - v1Score, changedOrders: changed
      };
    });
  }

  var api = {
    ORDERS_PER_SEQUENCE: ORDERS_PER_SEQUENCE, START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT, TIE_BREAK_SEAT: TIE_BREAK_SEAT,
    makeSeededRng: makeSeededRng, generateOrders: generateOrders, isValidBid: isValidBid,
    resolveOrder: resolveOrder, explainResolution: explainResolution, playLeg: playLeg,
    runDuel: runDuel, duelSteps: duelSteps, duelLogHash: duelLogHash,
    runLeaderboard: runLeaderboard, compareBotVersions: compareBotVersions
  };
  root.BotArenaEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
