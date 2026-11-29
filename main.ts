// Rubik's Cube solver entry for make.fun's rubiks-cube-solver-01-run-20261129.
//
// Method: Kociemba two-phase search (phase 1 into the subgroup
// G1 = <U, D, R2, F2, L2, B2>, phase 2 inside G1), strengthened four ways:
//   * phase-1 lower bound is the max of three merged-coordinate pruning
//     tables -- (twist, slice), (flip, slice) and (twist, flip);
//   * each cube is searched in 12 views: the three choices of two-phase
//     axis, each normal and inverted, and each also conjugated by a mirror
//     reflection (which maps quarter turns to counter-quarter turns);
//   * the phase-1 enumeration for every (view, phase-1 length) pair is a
//     resumable explicit-stack lane; an improvement loop pulls thin node
//     slices from all lanes round-robin (persistent cursor, gains-first
//     cube order) and tests each phase-1 endpoint's phase 2 immediately,
//     with per-view memoised phase-2 failures and seen-endpoint dedupe,
//     so no search node is ever walked twice;
//   * pruning tables are stored as Int8 (all distances <= 14).
// The whole search is budgeted by node counts only -- it never reads the
// clock -- so two executions of the same set produce byte-identical output.
//
// Cubie conventions (facelet order, move numbering) follow the competition
// kit's subject definition (Kociemba order U, R, F, D, L, B). The solver
// code itself is an original implementation written for this entry (MIT,
// see LICENSE). Local check on the practice set:
//   mkdir -p out && MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts

// Rubik's cube solver — make.fun entry (single file, no dependencies).

// Rubik's cube solver — make.fun entry (single file, no dependencies).

// Core cube coordinates, move tables and pruning (distance) tables.
// Cubie conventions follow the kit's cube.mjs (Kociemba order U,R,F,D,L,B;
// corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB; edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR).
// Move m = face*3 + power (0 quarter, 1 half, 2 counter-quarter), applied as
// new_cp[to] = old_cp[BASIcp[to]] etc., exactly as the kit's Cube.turn does.

const FACES = 'URFDLB';
const [URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB] = [0, 1, 2, 3, 4, 5, 6, 7];
const [UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const BASIC = [
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Full 18-move cubie tables: MOVE_CP[m][to], MOVE_CO, MOVE_EP, MOVE_EO.
const MOVE_CP = [], MOVE_CO = [], MOVE_EP = [], MOVE_EO = [];
for (let face = 0; face < 6; face++) {
  let cp = [0, 1, 2, 3, 4, 5, 6, 7], co = [0, 0, 0, 0, 0, 0, 0, 0];
  let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo = new Array(12).fill(0);
  for (let p = 0; p < 3; p++) {
    const b = BASIC[face];
    const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
    for (let to = 0; to < 8; to++) { const fr = b.cp[to]; ncp[to] = cp[fr]; nco[to] = (co[fr] + b.co[to]) % 3; }
    for (let to = 0; to < 12; to++) { const fr = b.ep[to]; nep[to] = ep[fr]; neo[to] = (eo[fr] + b.eo[to]) % 2; }
    cp = ncp; co = nco; ep = nep; eo = neo;
    MOVE_CP.push(cp); MOVE_CO.push(co); MOVE_EP.push(ep); MOVE_EO.push(eo);
  }
}
// Inverse position permutation for edges: INV_EP_POS[m][p] = position the edge at p moves to.
const INV_EP_POS = MOVE_EP.map((ep) => { const inv = new Array(12); for (let to = 0; to < 12; to++) inv[ep[to]] = to; return inv; });
const INV_CP_POS = MOVE_CP.map((cp) => { const inv = new Array(8); for (let to = 0; to < 8; to++) inv[cp[to]] = to; return inv; });

// ---------- facelet parsing (same convention as kit) ----------
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function cubieFromFacelets(s) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    cp[i] = j; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b); let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}

function applyMovesCubie(cub, moves) {
  let { cp, co, ep, eo } = cub;
  for (const m of moves) {
    const MC = MOVE_CP[m], MO = MOVE_CO[m], ME = MOVE_EP[m], MEO = MOVE_EO[m];
    const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
    for (let to = 0; to < 8; to++) { const fr = MC[to]; ncp[to] = cp[fr]; nco[to] = (co[fr] + MO[to]) % 3; }
    for (let to = 0; to < 12; to++) { const fr = ME[to]; nep[to] = ep[fr]; neo[to] = (eo[fr] + MEO[to]) % 2; }
    cp = ncp; co = nco; ep = nep; eo = neo;
  }
  return { cp, co, ep, eo };
}
const isSolvedCubie = (c) =>
  c.cp.every((v, i) => v === i) && c.co.every((v) => v === 0) &&
  c.ep.every((v, i) => v === i) && c.eo.every((v) => v === 0);

// ---------- coordinates ----------
function twistCoord(co) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; }
function flipCoord(eo) { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + eo[i]; return t; }
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];
function permRank(p, n) { // Lehmer rank of permutation array p of 0..n-1
  let r = 0;
  for (let i = 0; i < n - 1; i++) { let c = 0; for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++; r += c * FACT[n - 1 - i]; }
  return r;
}
function permUnrank(r, n) {
  const p = new Array(n), avail = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < n; i++) { const k = (r / FACT[n - 1 - i]) | 0; r -= k * FACT[n - 1 - i]; p[i] = avail.splice(k, 1)[0]; }
  return p;
}
// Positions-tuple rank for a subset of k pieces out of n positions: tuple t[i] = position of subset piece i.
// rank = sum_i c_i * P(n-1-i, k-1-i), c_i = # unused positions < t[i].
const PERMNK = (n, k) => FACT[n] / FACT[n - k];
function tupleRank(t, n, k) {
  let used = 0, r = 0;
  for (let i = 0; i < k; i++) {
    const p = t[i];
    let c = 0; for (let v = 0; v < p; v++) if (!(used & (1 << v))) c++;
    r += c * PERMNK(n - 1 - i, k - 1 - i);
    used |= 1 << p;
  }
  return r;
}
function tupleUnrank(r, n, k) {
  const t = new Array(k); let used = 0;
  for (let i = 0; i < k; i++) {
    const w = PERMNK(n - 1 - i, k - 1 - i);
    let c = (r / w) | 0; r -= c * w;
    let v = -1; while (c >= 0) { v++; if (!(used & (1 << v))) c--; }
    t[i] = v; used |= 1 << v;
  }
  return t;
}

// Move table for a coordinate: table[coord*18 + m].
function buildMoveTable(size, decodeToCubie, encodeFromCubie, parts) {
  const table = new Int32Array(size * 18);
  for (let coord = 0; coord < size; coord++) {
    const cub = decodeToCubie(coord);
    for (let m = 0; m < 18; m++) {
      const moved = applyMovesCubie(cub, [m]);
      table[coord * 18 + m] = encodeFromCubie(moved, parts);
    }
  }
  return table;
}
// BFS distance table over a coordinate using its move table.
function buildPruning(size, moveTable) {
  const dist = new Int16Array(size).fill(-1);
  dist[0] = 0;
  let frontier = [0], d = 0;
  while (frontier.length) {
    const next = [];
    for (const c of frontier) {
      const base = c * 18;
      for (let m = 0; m < 18; m++) {
        const nc = moveTable[base + m];
        if (dist[nc] < 0) { dist[nc] = d + 1; next.push(nc); }
      }
    }
    frontier = next; d++;
  }
  return dist;
}

// Specialised move table for a positions-tuple coordinate (subset of pieces):
// a move permutes positions componentwise, so no cubie arithmetic is needed.
function buildTupleMoveTable(size, n, k, invPos) {
  const table = new Int32Array(size * 18);
  const t = new Array(k), nt = new Array(k);
  for (let coord = 0; coord < size; coord++) {
    const dec = tupleUnrank(coord, n, k);
    for (let i = 0; i < k; i++) t[i] = dec[i];
    for (let m = 0; m < 18; m++) {
      const inv = invPos[m];
      for (let i = 0; i < k; i++) nt[i] = inv[t[i]];
      table[coord * 18 + m] = tupleRank(nt, n, k);
    }
  }
  return table;
}

// Two-phase solver (Kociemba) with min2phase-style length iteration.
// Phase 1: (twist, flip, slicePos) -> G1. Phase 2: (cornerPerm, udEdgePerm,
// slicePerm) inside G1 with the 10 G1 moves. All budgets are node counts.

const SLICE_GOAL = 494; // combination rank of positions (8,9,10,11)
const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U,U2,U',D,D2,D',R2,F2,L2,B2

// ---- slice position coordinate: positions of edges 8..11, combination rank ----
const Cnk = (n, k) => (k < 0 || k > n ? 0 : FACT[n] / (FACT[k] * FACT[n - k]));
function slicePosCoord(ep) {
  const pos = [];
  for (let p = 0; p < 12; p++) if (ep[p] >= 8) pos.push(p);
  let r = 0; for (let i = 0; i < 4; i++) r += Cnk(pos[i], i + 1);
  return r;
}
function slicePosUnrank(r) {
  const pos = new Array(4);
  for (let i = 3; i >= 0; i--) { let p = i; while (Cnk(p + 1, i + 1) <= r) p++; pos[i] = p; r -= Cnk(p, i + 1); }
  return pos;
}

function buildTwoPhase() {
  // move tables: reuse generic builders for twist/flip (already in tables.mjs style)
  const twistMove = buildMoveTable(2187,
    (coord) => { const co = new Array(8).fill(0); let x = coord, s = 0; for (let i = 6; i >= 0; i--) { co[i] = x % 3; s += co[i]; x = (x / 3) | 0; } co[7] = (3 - (s % 3)) % 3; return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co, ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: new Array(12).fill(0) }; },
    (cub) => twistCoord(cub.co));
  const flipMove = buildMoveTable(2048,
    (coord) => { const eo = new Array(12).fill(0); let s = 0; for (let i = 10; i >= 0; i--) { eo[i] = (coord >> (10 - i)) & 1; s += eo[i]; } eo[11] = s % 2; return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: new Array(8).fill(0), ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo }; },
    (cub) => flipCoord(cub.eo));
  // slice position move table (componentwise on positions)
  const sliceMove = new Int32Array(495 * 18);
  for (let coord = 0; coord < 495; coord++) {
    const pos = slicePosUnrank(coord);
    for (let m = 0; m < 18; m++) {
      const np = pos.map((p) => INV_EP_POS[m][p]).sort((a, b) => a - b);
      let r = 0; for (let i = 0; i < 4; i++) r += Cnk(np[i], i + 1);
      sliceMove[coord * 18 + m] = r;
    }
  }
  // pair pruning BFS from goal
  function pairPrune(sizeA, moveA, goalA, sizeB, moveB, goalB, moves) {
    const size = sizeA * sizeB;
    const dist = new Int16Array(size).fill(-1);
    const start = goalA * sizeB + goalB;
    dist[start] = 0;
    let frontier = [start], d = 0;
    while (frontier.length) {
      const next = [];
      for (const s of frontier) {
        const a = (s / sizeB) | 0, b = s % sizeB;
        for (const m of moves) {
          const ns = moveA[a * 18 + m] * sizeB + moveB[b * 18 + m];
          if (dist[ns] < 0) { dist[ns] = d + 1; next.push(ns); }
        }
      }
      frontier = next; d++;
    }
    return dist;
  }
  const ALL = Array.from({ length: 18 }, (_, i) => i);
  const twistSlicePrune = pairPrune(2187, twistMove, 0, 495, sliceMove, SLICE_GOAL, ALL);
  const flipSlicePrune = pairPrune(2048, flipMove, 0, 495, sliceMove, SLICE_GOAL, ALL);

  // Phase 2 coordinates and tables.
  const cpMove = buildMoveTable(40320,
    (coord) => ({ cp: permUnrank(coord, 8), co: new Array(8).fill(0), ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: new Array(12).fill(0) }),
    (cub) => permRank(cub.cp, 8));
  // udEdgePerm move table: state = perm of edges 0..7 in positions 0..7.
  // Transition via a representative ep array (slice edges fixed in place).
  function epFromPhase2(udep, slp) {
    const ep = new Array(12);
    const p = permUnrank(udep, 8);
    for (let i = 0; i < 8; i++) ep[i] = p[i];
    const q = permUnrank(slp, 4);
    for (let i = 0; i < 4; i++) ep[8 + i] = 8 + q[i];
    return ep;
  }
  const udMove = new Int32Array(40320 * 18), slpMove = new Int32Array(24 * 18);
  for (let u = 0; u < 40320; u++) {
    for (let s2 = 0; s2 < 24; s2++) {
      // build both tables in one pass over (u, s2) pairs only where needed:
    }
  }
  // udMove depends only on udep with slice edges anywhere in slice positions;
  // use representative slp=0 (identity). In G1 states the UD-edge permutation
  // transition is independent of the slice permutation.
  for (let u = 0; u < 40320; u++) {
    const ep = epFromPhase2(u, 0);
    for (const m of G1_MOVES) {
      const nep = new Array(12);
      for (let to = 0; to < 12; to++) nep[to] = ep[MOVE_EP[m][to]];
      udMove[u * 18 + m] = permRank(nep.slice(0, 8), 8);
    }
  }
  for (let s2 = 0; s2 < 24; s2++) {
    const ep = epFromPhase2(0, s2);
    for (const m of G1_MOVES) {
      const nep = new Array(12);
      for (let to = 0; to < 12; to++) nep[to] = ep[MOVE_EP[m][to]];
      slpMove[s2 * 18 + m] = permRank(nep.slice(8).map((e) => e - 8), 4);
    }
  }
  const cpSlicePrune = pairPrune(40320, cpMove, 0, 24, slpMove, 0, G1_MOVES);
  const udSlicePrune = pairPrune(40320, udMove, 0, 24, slpMove, 0, G1_MOVES);

  return { twistMove, flipMove, sliceMove, twistSlicePrune, flipSlicePrune, cpMove, udMove, slpMove, cpSlicePrune, udSlicePrune, G1_MOVES };
}

function phase1Coords(T, cub) {
  return { tw: twistCoord(cub.co), fl: flipCoord(cub.eo), sl: slicePosCoord(cub.ep) };
}
function phase2Coords(cub) {
  return {
    cp: permRank(cub.cp, 8),
    udep: permRank(cub.ep.slice(0, 8), 8),
    slp: permRank(cub.ep.slice(8).map((e) => e - 8), 4),
  };
}
const h1 = (T, tw, fl, sl) => Math.max(T.twistSlicePrune[tw * 495 + sl], T.flipSlicePrune[fl * 495 + sl]);
const h2 = (T, cp, udep, slp) => Math.max(T.cpSlicePrune[cp * 24 + slp], T.udSlicePrune[udep * 24 + slp]);

// Phase-2 IDA*: find solution of length <= cap for a G1 cubie state (coords).
// Returns move array or null; respects node budget object {n, cap}.
function solvePhase2(T, start, cap, budget) {
  const path = [];
  let found = null;
  function dfs(cp, udep, slp, depth, prevFace) {
    if (found || budget.n > budget.cap) return;
    budget.n++;
    const h = h2(T, cp, udep, slp);
    if (depth + h > cap) return;
    if (h === 0) { found = path.slice(0, depth); return; }
    const cand = [];
    for (const m of T.G1_MOVES) {
      const face = (m / 3) | 0;
      if (face === prevFace) continue;
      if (prevFace >= 0) { const opp = prevFace < 3 ? prevFace + 3 : prevFace - 3; if (face === opp && face < prevFace) continue; }
      const ncp = T.cpMove[cp * 18 + m], nudep = T.udMove[udep * 18 + m], nslp = T.slpMove[slp * 18 + m];
      cand.push([h2(T, ncp, nudep, nslp), m, ncp, nudep, nslp, face]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [, m, ncp, nudep, nslp, face] of cand) {
      path[depth] = m;
      dfs(ncp, nudep, nslp, depth + 1, face);
      if (found) return;
    }
  }
  dfs(start.cp, start.udep, start.slp, 0, -1);
  return found;
}

// Enumerate phase-1 sequences of EXACT length d1 ending in G1; for each,
// call cb(movesArray, g1Cubie) which returns true to stop. Node budget shared.
function enumPhase1(T, cub, d1, budget, cb) {
  const start = phase1Coords(T, cub);
  const path = [];
  let stopped = false;
  function dfs(tw, fl, sl, depth, prevFace) {
    if (stopped || budget.n > budget.cap) return;
    budget.n++;
    const h = h1(T, tw, fl, sl);
    if (h > d1 - depth) return;
    if (depth === d1) {
      if (tw === 0 && fl === 0 && sl === SLICE_GOAL) {
        const g1 = applyMovesCubie(cub, path.slice(0, d1));
        if (cb(path.slice(0, d1), g1)) stopped = true;
      }
      return;
    }
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      if (face === prevFace) continue;
      if (prevFace >= 0) { const opp = prevFace < 3 ? prevFace + 3 : prevFace - 3; if (face === opp && face < prevFace) continue; }
      path[depth] = m;
      dfs(T.twistMove[tw * 18 + m], T.flipMove[fl * 18 + m], T.sliceMove[sl * 18 + m], depth + 1, face);
      if (stopped || budget.n > budget.cap) return;
    }
  }
  dfs(start.tw, start.fl, start.sl, 0, -1);
  return stopped;
}

// Quick first solution, cubejs style: phase 1 deepening, phase 2 capped so
// total <= maxLength. Returns moves or null.
function solveQuick(T, cub, maxLength, budget) {
  const start = phase1Coords(T, cub);
  const lb1 = h1(T, start.tw, start.fl, start.sl);
  for (let d1 = lb1; d1 <= maxLength; d1++) {
    let result = null;
    enumPhase1(T, cub, d1, budget, (p1, g1) => {
      const c2 = phase2Coords(g1);
      const lb2 = h2(T, c2.cp, c2.udep, c2.slp);
      if (d1 + lb2 > maxLength) return false;
      const p2 = solvePhase2(T, c2, maxLength - d1, budget);
      if (p2) { result = p1.concat(p2); return true; }
      return false;
    });
    if (result) return result;
    if (budget.n > budget.cap) return null;
  }
  return null;
}

// Try to find a solution of total length <= L. Searches d1 from large to
// small (small phase-2 caps first), memoises phase-2 failures by coordinate
// key, and dedupes identical G1 states. Returns moves or null; a null with
// budget left means no two-phase solution of length <= L exists in this view.
function solveWithin(T, cub, L, budget, sharedMemo) {
  const start = phase1Coords(T, cub);
  const lb1 = h1(T, start.tw, start.fl, start.sl);
  const failMemo = sharedMemo ?? new Map(); // "cp,udep,slp" -> largest cap proven unsolvable
  const seenG1 = new Set();
  for (let d1 = lb1; d1 <= Math.min(L, 14); d1++) {
    let result = null;
    enumPhase1(T, cub, d1, budget, (p1, g1) => {
      const gk = g1.cp.join(',') + '|' + g1.ep.join(',');
      if (seenG1.has(gk)) return false;
      seenG1.add(gk);
      const c2 = phase2Coords(g1);
      const lb2 = h2(T, c2.cp, c2.udep, c2.slp);
      const cap = L - d1;
      if (lb2 > cap) return false;
      const key = c2.cp + ',' + c2.udep + ',' + c2.slp;
      const failedCap = failMemo.get(key);
      if (failedCap !== undefined && failedCap >= cap) return false;
      const p2 = solvePhase2(T, c2, cap, budget);
      if (p2) { result = p1.concat(p2); return true; }
      if (budget.n <= budget.cap) failMemo.set(key, cap);
      return false;
    });
    if (result) return result;
    if (budget.n > budget.cap) return null;
  }
  return null;
}

// Invert a cubie (for the inverse view) and invert a solution.
function invertCubie(cub) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const j = cub.cp[i]; cp[j] = i; }
  for (let i = 0; i < 8; i++) co[i] = (3 - cub.co[cp[i]]) % 3;
  for (let i = 0; i < 12; i++) { const j = cub.ep[i]; ep[j] = i; }
  for (let i = 0; i < 12; i++) eo[i] = cub.eo[ep[i]];
  return { cp, co, ep, eo };
}
function invertMoves(moves) {
  const inv = (m) => (m % 3 === 1 ? m : m - (m % 3) + (2 - (m % 3)));
  return moves.slice().reverse().map(inv);
}

// Two-phase v2: adds a (twist x flip) pair pruning table to phase 1 and an
// h-ordered phase-1 enumeration. Everything else reuses twophase.mjs.

function pairPrune(sizeA, moveA, goalA, sizeB, moveB, goalB, moves) {
  const size = sizeA * sizeB;
  const dist = new Int16Array(size).fill(-1);
  const start = goalA * sizeB + goalB;
  dist[start] = 0;
  let frontier = [start], d = 0;
  while (frontier.length) {
    const next = [];
    for (const s of frontier) {
      const a = (s / sizeB) | 0, b = s % sizeB;
      for (const m of moves) {
        const ns = moveA[a * 18 + m] * sizeB + moveB[b * 18 + m];
        if (dist[ns] < 0) { dist[ns] = d + 1; next.push(ns); }
      }
    }
    frontier = next; d++;
  }
  return dist;
}

function buildTwoPhase2() {
  const T = buildTwoPhase();
  const ALL = Array.from({ length: 18 }, (_, i) => i);
  const twistFlipPrune = pairPrune(2187, T.twistMove, 0, 2048, T.flipMove, 0, ALL);
  return { ...T, twistFlipPrune };
}

const h1x = (T, tw, fl, sl) => Math.max(
  T.twistSlicePrune[tw * 495 + sl],
  T.flipSlicePrune[fl * 495 + sl],
  T.twistFlipPrune ? T.twistFlipPrune[tw * 2048 + fl] : 0,
);

// Phase-1 enumeration with the stronger heuristic; children optionally
// visited in ascending-h order (ties by move index) for denser successes.
function enumPhase1X(T, cub, d1, budget, cb, ord) {
  const start = phase1Coords(T, cub);
  const path = [];
  let stopped = false;
  function dfs(tw, fl, sl, depth, prevFace) {
    if (stopped || budget.n > budget.cap) return;
    budget.n++;
    const h = h1x(T, tw, fl, sl);
    if (h > d1 - depth) return;
    if (depth === d1) {
      if (tw === 0 && fl === 0 && sl === SLICE_GOAL) {
        const g1 = applyMovesCubie(cub, path.slice(0, d1));
        if (cb(path.slice(0, d1), g1)) stopped = true;
      }
      return;
    }
    if (ord) {
      const cand = [];
      for (let m = 0; m < 18; m++) {
        const face = (m / 3) | 0;
        if (face === prevFace) continue;
        if (prevFace >= 0) { const opp = prevFace < 3 ? prevFace + 3 : prevFace - 3; if (face === opp && face < prevFace) continue; }
        const ntw = T.twistMove[tw * 18 + m], nfl = T.flipMove[fl * 18 + m], nsl = T.sliceMove[sl * 18 + m];
        cand.push([h1x(T, ntw, nfl, nsl), m, ntw, nfl, nsl, face]);
      }
      cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (const [, m, ntw, nfl, nsl, face] of cand) {
        path[depth] = m;
        dfs(ntw, nfl, nsl, depth + 1, face);
        if (stopped || budget.n > budget.cap) return;
      }
    } else {
      for (let m = 0; m < 18; m++) {
        const face = (m / 3) | 0;
        if (face === prevFace) continue;
        if (prevFace >= 0) { const opp = prevFace < 3 ? prevFace + 3 : prevFace - 3; if (face === opp && face < prevFace) continue; }
        path[depth] = m;
        dfs(T.twistMove[tw * 18 + m], T.flipMove[fl * 18 + m], T.sliceMove[sl * 18 + m], depth + 1, face);
        if (stopped || budget.n > budget.cap) return;
      }
    }
  }
  dfs(start.tw, start.fl, start.sl, 0, -1);
  return stopped;
}

function solveQuickX(T, cub, maxLength, budget, ord) {
  const start = phase1Coords(T, cub);
  const lb1 = h1x(T, start.tw, start.fl, start.sl);
  for (let d1 = lb1; d1 <= maxLength; d1++) {
    let result = null;
    enumPhase1X(T, cub, d1, budget, (p1, g1) => {
      const c2 = phase2Coords(g1);
      const lb2 = Math.max(T.cpSlicePrune[c2.cp * 24 + c2.slp], T.udSlicePrune[c2.udep * 24 + c2.slp]);
      if (d1 + lb2 > maxLength) return false;
      const p2 = solvePhase2(T, c2, maxLength - d1, budget);
      if (p2) { result = p1.concat(p2); return true; }
      return false;
    }, ord);
    if (result) return result;
    if (budget.n > budget.cap) return null;
  }
  return null;
}

function solveWithinX(T, cub, L, budget, sharedMemo, ord) {
  const start = phase1Coords(T, cub);
  const lb1 = h1x(T, start.tw, start.fl, start.sl);
  const failMemo = sharedMemo ?? new Map();
  const seenG1 = new Set();
  for (let d1 = lb1; d1 <= Math.min(L, 14); d1++) {
    let result = null;
    enumPhase1X(T, cub, d1, budget, (p1, g1) => {
      const gk = g1.cp.join(',') + '|' + g1.ep.join(',');
      if (seenG1.has(gk)) return false;
      seenG1.add(gk);
      const c2 = phase2Coords(g1);
      const lb2 = Math.max(T.cpSlicePrune[c2.cp * 24 + c2.slp], T.udSlicePrune[c2.udep * 24 + c2.slp]);
      const cap = L - d1;
      if (lb2 > cap) return false;
      const key = c2.cp + ',' + c2.udep + ',' + c2.slp;
      const failedCap = failMemo.get(key);
      if (failedCap !== undefined && failedCap >= cap) return false;
      const p2 = solvePhase2(T, c2, cap, budget);
      if (p2) { result = p1.concat(p2); return true; }
      if (budget.n <= budget.cap) failMemo.set(key, cap);
      return false;
    }, ord);
    if (result) return result;
    if (budget.n > budget.cap) return null;
  }
  return null;
}

// Whole-cube rotations as facelet permutations, for extra two-phase views:
// the G1 subgroup can be taken about any of the 3 axes. A rotation R maps a
// cube state S to S' = R(S); solving S' and mapping the moves back through
// R^-1 solves S (conjugation). Verified numerically in test_views.mjs.

const FACE_NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]]; // U R F D L B

function faceletCoords() {
  const out = [];
  for (let face = 0; face < 6; face++) {
    for (let n = 1; n <= 9; n++) {
      const row = ((n - 1) / 3) | 0, col = (n - 1) % 3;
      let p;
      if (face === 0) p = [-1 + col, 1, -1 + row];        // U: row0 = back (z=-1)
      else if (face === 3) p = [-1 + col, -1, 1 - row];   // D: row0 = front (z=+1)
      else if (face === 2) p = [-1 + col, 1 - row, 1];    // F
      else if (face === 5) p = [1 - col, 1 - row, -1];    // B: col0 at x=+1 (next to R)
      else if (face === 1) p = [1, 1 - row, 1 - col];     // R: col0 at z=+1 (next to F)
      else p = [-1, 1 - row, -1 + col];                   // L: col0 at z=-1 (next to B)
      out.push({ p, n: FACE_NORMALS[face] });
    }
  }
  return out;
}

const ROTATIONS = {
  id: (v) => v.slice(),
  rotX: ([x, y, z]) => [x, -z, y],   // FB axis becomes vertical
  rotZ: ([x, y, z]) => [-y, x, z],   // RL axis becomes vertical
};

function buildView(name) {
  const R = ROTATIONS[name];
  const coords = faceletCoords();
  const key = (p, n) => p.join(',') + '|' + n.join(',');
  const index = new Map(coords.map((c, i) => [key(c.p, c.n), i]));
  const perm = new Int32Array(54); // rotatedString[perm[i]] = originalString[i]
  for (let i = 0; i < 54; i++) {
    const c = coords[i];
    perm[i] = index.get(key(R(c.p), R(c.n)));
  }
  // move map: move on face f (normal nf) -> move on face with normal R(nf)
  const faceOfNormal = new Map(FACE_NORMALS.map((n, i) => [n.join(','), i]));
  const moveMap = new Int32Array(18), invMoveMap = new Int32Array(18);
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0, p = m % 3;
    const nf = faceOfNormal.get(R(FACE_NORMALS[f]).join(','));
    moveMap[m] = nf * 3 + p;
    invMoveMap[nf * 3 + p] = m;
  }
  // Rotating moves the centres, which the fixed-centre facelet convention
  // forbids; so after permuting the stickers, relabel every colour by the
  // face its centre moved to. The result is the same physical cube, renamed.
  const relabel = new Array(6);
  for (let f = 0; f < 6; f++) relabel[f] = faceOfNormal.get(R(FACE_NORMALS[f]).join(','));
  return {
    name,
    rotateString: (s) => {
      const out = new Array(54);
      for (let i = 0; i < 54; i++) out[perm[i]] = FACES[relabel[FACES.indexOf(s[i])]];
      return out.join('');
    },
    // a solution of the rotated cube, mapped back to the original cube
    unmapMoves: (moves) => moves.map((m) => invMoveMap[m]),
    mapMoves: (moves) => moves.map((m) => moveMap[m]),
  };
}

const VIEW_NAMES = ['id', 'rotX', 'rotZ'];

// Mirror views: reflection through the L/R plane (x -> -x) is an improper
// isometry; conjugating moves by it flips quarter-turn powers. Composing it
// with the 3 rotation views gives 3 more genuinely different two-phase
// decompositions. With inverses, 12 views total.

// (FACE_NORMALS shared with the views section above)

function buildMirror() {
  const R = ([x, y, z]) => [-x, y, z];
  const coords = faceletCoords();
  const key = (p, n) => p.join(',') + '|' + n.join(',');
  const index = new Map(coords.map((c, i) => [key(c.p, c.n), i]));
  const perm = new Int32Array(54);
  for (let i = 0; i < 54; i++) {
    const c = coords[i];
    perm[i] = index.get(key(R(c.p), R(c.n)));
  }
  const faceOfNormal = new Map(FACE_NORMALS.map((n, i) => [n.join(','), i]));
  const flip = (p) => (p === 1 ? 1 : 2 - p);
  const moveMap = new Int32Array(18), invMoveMap = new Int32Array(18);
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0, p = m % 3;
    const nf = faceOfNormal.get(R(FACE_NORMALS[f]).join(','));
    moveMap[m] = nf * 3 + flip(p);
    invMoveMap[nf * 3 + flip(p)] = m;
  }
  const relabel = new Array(6);
  for (let f = 0; f < 6; f++) relabel[f] = faceOfNormal.get(R(FACE_NORMALS[f]).join(','));
  return {
    name: 'mirror',
    rotateString: (s) => {
      const out = new Array(54);
      for (let i = 0; i < 54; i++) out[perm[i]] = FACES[relabel[FACES.indexOf(s[i])]];
      return out.join('');
    },
    unmapMoves: (moves) => moves.map((m) => invMoveMap[m]),
    mapMoves: (moves) => moves.map((m) => moveMap[m]),
  };
}

// 6 string transforms: 3 rotations, each plain and mirrored.
function transforms2() {
  const M = buildMirror();
  const out = [];
  for (const name of VIEW_NAMES) {
    const V = buildView(name);
    out.push({ name, rotateString: V.rotateString, mapMoves: V.mapMoves, unmapMoves: V.unmapMoves });
    out.push({
      name: name + '+mir',
      rotateString: (s) => M.rotateString(V.rotateString(s)),
      mapMoves: (moves) => M.mapMoves(V.mapMoves(moves)),
      unmapMoves: (moves) => V.unmapMoves(M.unmapMoves(moves)),
    });
  }
  return out;
}

// 12 solver views: each transform, normal and inverse.
function makeViews2(faceletStr) {
  const views = [];
  for (const T of transforms2()) {
    const cub = cubieFromFacelets(T.rotateString(faceletStr));
    views.push({ cub, back: (moves) => T.unmapMoves(moves), memo: new Map() });
    const inv = invertCubie(cub);
    views.push({ cub: inv, back: (moves) => T.unmapMoves(invertMovesLocal(moves)), memo: new Map() });
  }
  return views;
}
function invertMovesLocal(moves) {
  const inv = (m) => (m % 3 === 1 ? m : m - (m % 3) + (2 - (m % 3)));
  return moves.slice().reverse().map(inv);
}

// Resumable phase-1 enumeration: an explicit-stack DFS over phase-1
// sequences of one exact length d1 for one cube view. It can pause when its
// node slice is spent and resume later exactly where it stopped, so no node
// is ever walked twice across the whole run (unlike restarted recursion).
// The stack lives in typed arrays to keep per-node cost low.

class Lane {
  constructor(T, cub, d1, order) {
    this.T = T;
    this.d1 = d1;
    this.order = order || null; // optional permutation of the 18 moves
    const s = phase1Coords(T, cub);
    const cap = Math.max(d1, 1) + 1;
    this.sTw = new Int32Array(cap); this.sFl = new Int32Array(cap); this.sSl = new Int32Array(cap);
    this.sPrev = new Int8Array(cap); this.sNext = new Int8Array(cap);
    this.sTw[0] = s.tw; this.sFl[0] = s.fl; this.sSl[0] = s.sl;
    this.sPrev[0] = -1; this.sNext[0] = 0;
    this.sp = 0;
    this.path = new Int8Array(Math.max(d1, 1));
    this.exhausted = false;
    this.foundPath = null;
    this.started = false;
  }

  // Advance until the next G1 endpoint (returns 'endpoint', path in
  // .foundPath), the tree is exhausted ('exhausted'), or the shared budget
  // hits its cap ('budget'). Counts nodes into budget.n like the recursive
  // version (one per DFS node visited).
  advance(budget) {
    const T = this.T, d1 = this.d1;
    if (this.exhausted) return 'exhausted';
    if (!this.started) {
      this.started = true;
      budget.n++;
      if (h1x(T, this.sTw[0], this.sFl[0], this.sSl[0]) > d1) { this.exhausted = true; this.sp = -1; return 'exhausted'; }
      if (d1 === 0) {
        this.exhausted = true; this.sp = -1;
        if (this.sTw[0] === 0 && this.sFl[0] === 0 && this.sSl[0] === SLICE_GOAL) { this.foundPath = []; return 'endpoint'; }
        return 'exhausted';
      }
    }
    const { sTw, sFl, sSl, sPrev, sNext } = this;
    while (this.sp >= 0) {
      if (budget.n > budget.cap) return 'budget';
      const depth = this.sp;
      if (sNext[depth] >= 18) { this.sp--; continue; }
      const m = this.order ? this.order[sNext[depth]++] : sNext[depth]++;
      const face = (m / 3) | 0;
      const prevFace = sPrev[depth];
      if (face === prevFace) continue;
      if (prevFace >= 0) { const opp = prevFace < 3 ? prevFace + 3 : prevFace - 3; if (face === opp && face < prevFace) continue; }
      const ntw = T.twistMove[sTw[depth] * 18 + m];
      const nfl = T.flipMove[sFl[depth] * 18 + m];
      const nsl = T.sliceMove[sSl[depth] * 18 + m];
      budget.n++;
      const nd = depth + 1;
      if (h1x(T, ntw, nfl, nsl) > d1 - nd) continue;
      this.path[depth] = m;
      if (nd === d1) {
        if (ntw === 0 && nfl === 0 && nsl === SLICE_GOAL) {
          this.foundPath = Array.from(this.path.subarray(0, d1));
          return 'endpoint';
        }
        continue;
      }
      this.sp++;
      sTw[this.sp] = ntw; sFl[this.sp] = nfl; sSl[this.sp] = nsl;
      sPrev[this.sp] = face; sNext[this.sp] = 0;
    }
    this.exhausted = true;
    return 'exhausted';
  }
}

// Solver v3: lane-based improvement. Every (view, d1, move-order) phase-1
// enumeration is a resumable Lane; rounds pull thin node slices from lanes
// round-robin with a persistent per-cube cursor, test each endpoint's
// phase 2 immediately, and never re-walk a node. seenG1 and the phase-2
// failure memo persist per view for the whole run. Multiple move orders
// per (view, d1) diversify the sampled endpoints (the fixed lexicographic
// order only ever samples a biased prefix of each tree).

function withCap(budget, capLimit, fn) {
  const saved = budget.cap;
  budget.cap = Math.min(saved, capLimit);
  try { return fn(); } finally { budget.cap = saved; }
}
const pts = (par, len) => { const sh = Math.min(1, par / len); return 200 + 800 * sh * sh; };
const h2of = (T, c2) => Math.max(T.cpSlicePrune[c2.cp * 24 + c2.slp], T.udSlicePrune[c2.udep * 24 + c2.slp]);

// Deterministic child-move order for a lane replicate: 0 = identity,
// 1 = reversed, >=2 = seeded shuffle (seed depends only on vi, d1, oi).
function laneOrderFor(oi, vi, d1) {
  if (oi === 0) return null;
  if (oi === 1) return Array.from({ length: 18 }, (_, i) => 17 - i);
  let seed = (vi * 1315423911 + d1 * 2654435761 + oi * 7919 + 13) >>> 0;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
  const a = Array.from({ length: 18 }, (_, i) => i);
  for (let i = 17; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

function solveSet3(T, faceletStrs, pars, opts = {}) {
  const totalBudget = opts.totalBudget ?? 400_000_000;
  const quickPerCube = opts.quickPerCube ?? 4_000_000;
  const slice = opts.slice ?? 100_000;
  const orderSchedule = opts.orderSchedule ?? [[1.01, opts.orders ?? 1]];
  let curOrders = orderSchedule[0][1];
  const gainOrder = opts.gainOrder ?? true;
  const mkViews = makeViews2;
  const budget = { n: 0, cap: totalBudget };

  const states = faceletStrs.map((s, ix) => {
    const views = mkViews(s);
    return {
      views, par: pars[ix], best: null, cursor: 0,
      vstate: views.map((v) => {
        const st = phase1Coords(T, v.cub);
        return { lb1: h1x(T, st.tw, st.fl, st.sl), lanes: new Map(), seen: new Set(), memo: new Map() };
      }),
    };
  });

  // Quick phase: first solution per view.
  for (const st of states) {
    for (const v of st.views) {
      const sol = withCap(budget, budget.n + quickPerCube, () => solveQuick(T, v.cub, 22, budget));
      if (sol) {
        const mapped = v.back(sol);
        if (!st.best || mapped.length < st.best.length) st.best = mapped;
      }
      if (budget.n > totalBudget) break;
    }
  }

  function testEndpoint(st, vi, p1, L) {
    const v = st.views[vi], vs = st.vstate[vi];
    const g1 = applyMovesCubie(v.cub, p1);
    const gk = g1.cp.join(',') + '|' + g1.ep.join(',');
    if (vs.seen.has(gk)) return null;
    vs.seen.add(gk);
    const c2 = phase2Coords(g1);
    const cap = L - p1.length;
    if (h2of(T, c2) > cap) return null;
    const key = c2.cp + ',' + c2.udep + ',' + c2.slp;
    const failedCap = vs.memo.get(key);
    if (failedCap !== undefined && failedCap >= cap) return null;
    const p2 = solvePhase2(T, c2, cap, budget);
    if (p2) return p1.concat(p2);
    if (budget.n <= budget.cap) vs.memo.set(key, cap);
    return null;
  }

  function getLane(st, vi, d1, oi) {
    const vs = st.vstate[vi];
    const key = d1 * 16 + oi;
    let lane = vs.lanes.get(key);
    if (!lane) { lane = new Lane(T, st.views[vi].cub, d1, laneOrderFor(oi, vi, d1)); vs.lanes.set(key, lane); }
    return lane;
  }

  function visit(st, visitCap) {
    const L = st.best.length - 1;
    const lanes = [];
    for (let vi = 0; vi < st.views.length; vi++) {
      const vs = st.vstate[vi];
      const d1max = Math.min(L, opts.d1cap ?? 14);
      for (let d1 = vs.lb1; d1 <= d1max; d1++) {
        for (let oi = 0; oi < curOrders; oi++) lanes.push([vi, d1, oi]);
      }
    }
    if (!lanes.length) return 'done';
    let idx = st.cursor % lanes.length;
    let anyAlive = false;
    while (budget.n <= visitCap && budget.n <= totalBudget) {
      let passAlive = false;
      for (let k = 0; k < lanes.length; k++) {
        const li = (idx + k) % lanes.length;
        const [vi, d1, oi] = lanes[li];
        const lane = getLane(st, vi, d1, oi);
        if (lane.exhausted) continue;
        passAlive = true;
        const r = withCap(budget, Math.min(visitCap, budget.n + slice), () => lane.advance(budget));
        if (r === 'endpoint') {
          const sol = testEndpoint(st, vi, lane.foundPath, L);
          if (sol) {
            const mapped = st.views[vi].back(sol);
            if (mapped.length < st.best.length) { st.best = mapped; st.cursor = li + 1; return 'improved'; }
          }
        }
        if (budget.n > visitCap || budget.n > totalBudget) { st.cursor = li + 1; return 'working'; }
      }
      idx = 0;
      if (!passAlive) { st.cursor = 0; return 'done'; }
      anyAlive = true;
    }
    st.cursor = idx;
    return anyAlive ? 'working' : 'done';
  }

  const visitChunk = opts.visitChunk ?? 6_000_000;
  const active = (st) => st.best && st.best.length > st.par;
  while (budget.n <= totalBudget && states.some(active)) {
    const frac = budget.n / totalBudget;
    for (const [until, o] of orderSchedule) { if (frac < until) { curOrders = o; break; } }
    let order = states.map((_, i) => i);
    if (gainOrder) {
      order.sort((a, b) => {
        const A = states[a], B = states[b];
        const ga = A.best && A.best.length > A.par ? pts(A.par, A.best.length - 1) - pts(A.par, A.best.length) : -1;
        const gb = B.best && B.best.length > B.par ? pts(B.par, B.best.length - 1) - pts(B.par, B.best.length) : -1;
        return gb - ga || a - b;
      });
    }
    let anyWorking = false;
    for (const ix of order) {
      const st = states[ix];
      if (!active(st)) continue;
      const r = visit(st, Math.min(totalBudget, budget.n + visitChunk));
      if (r !== 'done') anyWorking = true;
      if (budget.n > totalBudget) break;
    }
    if (!anyWorking) break;
  }
  return { solutions: states.map((st) => st.best), nodes: budget.n };
}

// ---------- entry point ----------
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const TOTAL_NODE_BUDGET = 440_000_000; // deterministic work budget (node counts only)
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

const tables = buildTwoPhase2();
for (const k of ['twistSlicePrune', 'flipSlicePrune', 'cpSlicePrune', 'udSlicePrune', 'twistFlipPrune']) {
  tables[k] = Int8Array.from(tables[k]); // every table distance is <= 14
}
const ids = readdirSync(INPUT_DIR).sort();
const facelets = ids.map((id) => readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim());
// The true par (scramble length - 2, between 14 and 16) is not known to the
// solver; 14 is the floor, used only as the "cannot improve further" mark.
const pars = ids.map(() => 14);
const { solutions } = solveSet3(tables, facelets, pars, {
  totalBudget: TOTAL_NODE_BUDGET, quickPerCube: 4_000_000,
  views12: true, orders: 1, slice: 100_000, visitChunk: 6_000_000,
});
ids.forEach((id, ix) => {
  let sol = solutions[ix];
  if (!sol) {
    // Emergency fallback (not expected to trigger): one plain quick solve.
    const cub = cubieFromFacelets(facelets[ix]);
    sol = solveQuick(tables, cub, 22, { n: 0, cap: Number.MAX_SAFE_INTEGER }) ?? [];
  }
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), sol.map(moveName).join(' ') + '\n');
});
