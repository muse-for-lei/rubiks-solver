// Rubik's Cube solver entry for make.fun's rubiks-cube-solver-01-run-20261129.
// Source ships minified + Brotli-packed in solver.br (same repository),
// decompressed with Node's built-in zlib. Method: Kociemba two-phase
// over 12 views + a symmetry-MITM phase-1 attack whose phase-1 trees
// are walked once per (cube, view, depth) and cached; phase-2 attempts
// replay from the cache as targets descend. Round-12 policy, fitted by
// A/B on 100 unseen scrambles (each trim is per-set score-identical to
// the untrimmed round-11 hot config): merge-cleaned quick floor,
// depth-12 probes on views 1/4/0/5 round-robin, wide views 8/9 only
// for cubes at length >= 18, a depth-13 deep pass for cubes at
// length >= 20 (views 4/1, 4.5M phase budget, no descents below
// target 15), a depth-11 late pass on view 1 only, then a wide
// depth-12 replay. Budgets are node/charge counts only -- never the
// clock -- so runs are identical.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { join } from 'node:path';

const src = brotliDecompressSync(readFileSync(new URL('./solver.br', import.meta.url))).toString('utf8');
const api = new Function(src + ';return globalThis.__api;')();
const { buildTwoPhase2Fast, buildSigma11, solveSet16, solveQuick, cubieFromFacelets, FACES } = api;

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

const tables = buildTwoPhase2Fast();
for (const k of ['twistSlicePrune', 'flipSlicePrune', 'cpSlicePrune', 'udSlicePrune', 'twistFlipPrune']) {
  tables[k] = Int8Array.from(tables[k]); // every table distance is <= 14
}
const ids = readdirSync(INPUT_DIR).sort();
const facelets = ids.map((id) => readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim());
// The true par (scramble length - 2, between 14 and 16) is not known to the
// solver; 14 is the floor, used only for gain ordering / stopping marks.
const pars = ids.map(() => 14);
const sigma = buildSigma11(tables);
const { solutions } = solveSet16(tables, sigma, facelets, pars, {
  laneBudget: 1_000_000, attackBudget: 85_000_000,
  segCap: 3_200_000, cubeCap: 40_000_000,
  quickPerCube: 4_000_000,
  mergeFloor: true, polishBudget: 0, polishWhere: 'pre',
  probeViews: [1, 4, 0, 5], probeD1s: [12],
  wideViews: [8, 9], wideD1s: [12], wideMinBest: 18,
  latePhases: [
    { d1s: [13], views: [4, 1], segCap: 12_000_000, minBest: 20, budget: 4_500_000, floor: 15 },
    { d1s: [11], views: [1] },
    { d1s: [12], views: [8, 9], minBest: 18 },
  ],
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
