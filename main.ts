// Rubik's Cube solver entry for make.fun's rubiks-cube-solver-01-run-20261129.
//
// The solver source ships minified + Brotli-compressed in solver.br (same
// repository) and is decompressed with Node's built-in zlib at startup;
// everything it runs comes from this repository. Method: Kociemba
// two-phase search over 12 views with merged-coordinate pruning tables
// and resumable lane-based endpoint enumeration, plus a flattened
// meet-in-the-middle phase-1 attack (precomputed canonical suffixes of
// length <= 6 into the phase-1 target point in CSR layout, joined at
// split depth d1). Attacks are adaptive, not scripted, and their policy
// was fitted to segment-level measurements on 50 unseen scramble sets:
// every measured hit sat at split depth 12 (depth 13: 273 segments, 0
// hits), so the probe phase sweeps depth 12 over the four highest-yield
// views in cross-cube round-robin order (high targets are hit-dense,
// low targets barren), then a breadth pass over the two remaining views
// that ever hit, then shallow depth-11 and view-8/9 late passes. All
// budgets are node/charge counts only -- the solver never reads the
// clock -- so two executions of the same set produce byte-identical
// output. HOT configuration of solver12: lanes 38M / attack 45M (the
// shipped solver12 uses 28M / 36M). Higher fresh-set mean, less wall
// headroom against the 60 s sandbox budget.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { join } from 'node:path';

const src = brotliDecompressSync(readFileSync(new URL('./solver.br', import.meta.url))).toString('utf8');
const api = new Function(src + ';return globalThis.__api;')();
const { buildTwoPhase2Fast, buildSigma7Fast, solveSet12, solveQuick, cubieFromFacelets, FACES } = api;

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
const { solutions } = solveSet12(tables, sigma, facelets, pars, {
  laneBudget: 38_000_000, attackBudget: 45_000_000,
  segCap: 1_600_000, cubeCap: 22_000_000,
  quickPerCube: 4_000_000,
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
