# Rubik's Cube solver — make.fun rubiks-cube-solver-01-run-20261129

A single-file Node program (`main.ts`, no dependencies) that solves every
cube of a set in one run: it reads `/input/<id>/cube.txt` (or
`$MAKEFUN_INPUT_DIR`) and writes `/output/<id>/solution.txt` (or
`$MAKEFUN_OUTPUT_DIR`) in the half-turn metric.

## Method

Kociemba's two-phase algorithm, implemented from scratch for this entry:

- **Coordinates and tables** (built at startup, ~2.4 s): twist, flip and
  slice-position coordinates for phase 1; corner-permutation, UD-edge
  permutation and slice-permutation coordinates for phase 2. Pruning uses
  merged-coordinate BFS tables — (twist × slice), (flip × slice) and
  (twist × flip) for phase 1, (cornerPerm × slicePerm) and
  (udEdgePerm × slicePerm) for phase 2. All pruning tables are stored as
  Int8 (every distance is ≤ 14).
- **Twelve views per cube**: the two-phase subgroup G1 can be taken about
  any of the three axes, each axis view is also solved inverted, and each
  of those six is also conjugated by a mirror reflection (which maps
  quarter turns to counter-quarter turns; whole-cube symmetries are done
  as facelet permutations plus colour relabelling, and solutions are
  mapped back by conjugation). A quick two-phase pass over all views
  gives an incumbent of at most 22 moves.
- **Resumable-lane improvement**: the phase-1 enumeration for every
  (view, phase-1 length) pair is an explicit-stack, resumable lane. An
  improvement loop pulls thin node slices from all lanes round-robin
  (persistent per-cube cursor; cubes ordered by the points gained from
  one more move saved) and tests each phase-1 endpoint's phase 2
  immediately. Phase-2 failures are memoised by coordinate key per view
  and identical phase-1 endpoints are deduplicated, so no search node is
  ever walked twice — extra budget goes only into unexplored tree.
- **Determinism**: the search is budgeted purely by node counts (440M
  for the set). The program never reads the clock, the network, or
  anything outside the input/output directories, so two executions on
  the same set write byte-identical solutions.

## Practice-set result (kit's own scorer)

| | score | lengths (par in brackets) |
|---|---|---|
| house baseline two-phase 1.0.0 | 564,967 | 21, 22, 22, 22, 22, 22, 22, 22, 22, 21 |
| this entry | **746,041** | 16 (14), 19 (15), 18 (14), 15 (14), 17 (16), 19 (14), 20 (14), 19 (15), 20 (16), 17 (15) |

Runtime on the practice set: ~36 s of the 60 s wall (1 CPU), all 10
instances answered, two runs byte-identical. The score comes from being
2–7 moves shorter than the baseline on every cube (best gaps to par:
+1 on i004 and i005).

## Layout

- `main.ts` — everything: cubie model, coordinate/table builders,
  two-phase search, rotation/mirror views, resumable lanes, driver and
  file IO.
- `LICENSE` — MIT.
