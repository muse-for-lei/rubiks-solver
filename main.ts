// Rubik's Cube solver entry for make.fun's rubiks-cube-solver-01-run-20261129.
// Source ships minified + Brotli-packed in solver.br (same repository),
// decompressed with Node's built-in zlib; everything it runs comes from
// this repository. Method: Kociemba two-phase over 12 views with merged
// pruning tables + a flattened MITM phase-1 attack (canonical suffixes
// <= 6 in CSR layout, joined at split depth 12). Round-10 policy, fitted
// by A/B on 100 unseen scrambles: the lane phase is only a cheap floor
// (attack charges buy far more score per node), the floor is merge-
// cleaned (adjacent same-face moves combined), then attacks sweep
// depth 12 over the four highest-yield views in cross-cube round-robin
// order, breadth over views 8/9, and a depth-11 late pass. Budgets are
// node/charge counts only -- never the clock -- so runs are identical.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { join } from 'node:path';

const src = brotliDecompressSync(readFileSync(new URL('./solver.br', import.meta.url))).toString('utf8');
const api = new Function(src + ';return globalThis.__api;')();
const { buildTwoPhase2Fast, buildSigma7Fast, solveSet13, solveQuick, cubieFromFacelets, FACES } = api;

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
const sigma = buildSigma7Fast(tables);
const { solutions } = solveSet13(tables, sigma, facelets, pars, {
  laneBudget: 2_000_000, attackBudget: 59_000_000,
  segCap: 1_600_000, cubeCap: 22_000_000,
  quickPerCube: 4_000_000,
  mergeFloor: true, polishBudget: 0, polishWhere: 'pre',
  probeViews: [1, 4, 0, 5], probeD1s: [12],
  wideViews: [8, 9], wideD1s: [12],
  latePhases: [
    { d1s: [11], views: [1, 4, 0, 5] },
    { d1s: [12], views: [8, 9] },
  ],
  roundRobin: true,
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
