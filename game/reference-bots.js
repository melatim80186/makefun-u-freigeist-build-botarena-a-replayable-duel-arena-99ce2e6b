// BotArena reference bots + the bot interface developers code against.
// Bot interface: bid(visibleState) -> integer bid, or null to pass.
// visibleState = { size, ceiling, cost, capacityLeft, ordersLeft, seat, seed,
//                  orderIndex, leg, score, startCapacity, costPerUnit }
// A bid only counts if cost < bid <= ceiling and capacityLeft >= size; anything
// else is a pass. Every bot below is deterministic: no Math.random, ever.
(function (root) {
  "use strict";

  // Clamp a wished-for bid into the legal window, or pass when no legal bid exists.
  function legalBid(state, wish) {
    if (state.capacityLeft < state.size) return null;
    if (state.ceiling <= state.cost) return null; // no integer above cost fits under the ceiling
    var bid = Math.round(wish);
    if (bid <= state.cost) bid = state.cost + 1;
    if (bid > state.ceiling) bid = state.ceiling;
    return bid;
  }

  // Value density: ceiling points per capacity unit. High density = rich order.
  function valueDensity(state) { return state.ceiling / state.size; }

  // Sprint: bids just above cost to win volume while capacity lasts.
  function sprintBid(state) {
    if (state.capacityLeft < state.size) return null;
    return legalBid(state, state.cost + 1); // minimum legal bid, every order, until capacity runs out
  }

  // Marge: bids for margin near the ceiling, passes thin orders outright.
  function margeBid(state) {
    if (state.ceiling - state.cost < 6) return null; // thin order: not worth the capacity
    return legalBid(state, state.ceiling - 1);
  }

  // Taktik v1: adapts to remaining capacity vs orders left, but prices flatly.
  function taktikV1Bid(state) {
    if (state.capacityLeft < state.size) return null;
    var capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
    if (capacityPerOrder < 0.7 && valueDensity(state) < 4.5) return null;
    var d = valueDensity(state);
    var margin = d >= 7 ? 6 : d >= 5 ? 3 : 2; // crude density steps: no scarcity sense, leaves money behind
    return legalBid(state, state.cost + margin);
  }

  // Taktik v2: scarcity-aware pricing — bids keener on rich orders, walks away
  // from low-density orders when capacity is tight, spends freely at the end.
  function taktikV2Bid(state) {
    if (state.capacityLeft < state.size) return null;
    var density = valueDensity(state);
    var capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
    var endgame = state.ordersLeft <= 5;
    if (!endgame && capacityPerOrder < 1.0 && density < 5.2) return null; // save scarce capacity
    if (!endgame && capacityPerOrder < 0.55 && density < 6.5) return null;
    var gap = state.ceiling - state.cost;
    var margin; // points above cost: rich orders can carry a fat margin and still undercut
    if (density >= 6) margin = Math.max(4, Math.round(gap * 0.42));
    else if (density >= 4.5) margin = Math.max(3, Math.round(gap * 0.34));
    else if (density >= 3.8) margin = Math.max(3, Math.round(gap * 0.28));
    else margin = 3;                       // poor order: thin margin or walk away (above)
    if (endgame && state.capacityLeft >= state.size * 2) margin = Math.max(2, margin - 2);
    if (capacityPerOrder > 2) margin = Math.max(2, margin - 1); // capacity will expire: compete harder
    var wish = Math.min(state.cost + margin, state.ceiling - 1); // never bid the ceiling itself
    return legalBid(state, wish);
  }

  // Zufall-fix: seeded pseudo-random bids, derived from seed + leg + order index.
  function zufallFixBid(state) {
    if (state.capacityLeft < state.size || state.ceiling <= state.cost) return null;
    var h = 0x811c9dc5, text = state.seed + ":" + state.leg + ":" + state.orderIndex + ":" + state.seat;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
    var roll = (h >>> 0) / 4294967296;
    if (roll < 0.12) return null; // sometimes sits an order out, still deterministically
    var span = state.ceiling - state.cost;
    return legalBid(state, state.cost + 1 + Math.floor(roll * span));
  }

  // Banker: selective — only high value-density orders, at a calm mid bid.
  function bankerBid(state) {
    if (valueDensity(state) < 5.5) return null;
    if (state.ordersLeft <= 4 && state.capacityLeft >= state.size * 2 && valueDensity(state) >= 4.5) {
      return legalBid(state, state.cost + Math.ceil((state.ceiling - state.cost) / 3));
    }
    return legalBid(state, state.cost + Math.ceil((state.ceiling - state.cost) / 2));
  }

  // The six built-in bots, each with the one-line strategy shown in the UI.
  var REFERENCE_BOTS = [
    { id: "sprint", name: "Sprint", color: "#ffb020", bid: sprintBid,
      strategy: "Bids just above cost — wins volume while capacity lasts." },
    { id: "marge", name: "Marge", color: "#ff5d8f", bid: margeBid,
      strategy: "Bids near the ceiling for margin; passes thin orders." },
    { id: "taktik-v1", name: "Taktik v1", color: "#38b6ff", bid: taktikV1Bid,
      strategy: "Adapts to capacity vs orders left, prices flatly." },
    { id: "taktik-v2", name: "Taktik v2", color: "#2ee6a8", bid: taktikV2Bid,
      strategy: "Scarcity-aware: keen on rich orders, skips low density when tight." },
    { id: "zufall-fix", name: "Zufall-fix", color: "#b78bff", bid: zufallFixBid,
      strategy: "Seeded pseudo-random bids from seed + order index." },
    { id: "banker", name: "Banker", color: "#ffd166", bid: bankerBid,
      strategy: "Selective: only high value-density orders, mid bids." }
  ];

  function botById(id) {
    for (var i = 0; i < REFERENCE_BOTS.length; i++) if (REFERENCE_BOTS[i].id === id) return REFERENCE_BOTS[i];
    return REFERENCE_BOTS[0];
  }

  // Developer interface, documented on the Developer screen and in the README.
  var BOT_INTERFACE_DOC = [
    "function myBot(s) { // s = visibleState",
    "  // { size, ceiling, cost, capacityLeft, ordersLeft, seat,",
    "  //   seed, orderIndex, leg, score, startCapacity, costPerUnit }",
    "  if (s.capacityLeft < s.size) return null; // pass",
    "  return s.cost + 2; // integer bid: cost < bid <= ceiling",
    "}"
  ].join("\n");

  var api = { REFERENCE_BOTS: REFERENCE_BOTS, botById: botById, legalBid: legalBid,
    valueDensity: valueDensity, BOT_INTERFACE_DOC: BOT_INTERFACE_DOC };
  root.BotArenaBots = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
