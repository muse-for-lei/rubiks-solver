# Rubik's Cube solver — make.fun rubiks-cube-solver-01-run-20261129

A Node program (no dependencies) that solves every cube of a set in one
run: it reads `/input/<id>/cube.txt` (or `$MAKEFUN_INPUT_DIR`) and writes
`/output/<id>/solution.txt` (or `$MAKEFUN_OUTPUT_DIR`) in the half-turn
metric. `main.ts` is a small loader: the solver source ships
Brotli-compressed in `solver.br` (same repository) and is decompressed
with Node's built-in zlib at startup — everything it runs comes from
this repository.

## Method

Kociemba's two-phase algorithm, implemented from scratch for this entry:

- **Coordinates and tables** (built at startup): twist, flip and
  slice-position coordinates for phase 1; corner-permutation, UD-edge
  permutation and slice-permutation coordinates for phase 2. Pruning uses
  merged-coordinate BFS tables — (twist × slice), (flip × slice) and
  (twist × flip) for phase 1, (cornerPerm × slicePerm) and
  (udEdgePerm × slicePerm) for phase 2. All pruning tables are stored as
  Int8 (every distance is ≤ 14).
- **Twelve views per cube**: the two-phase subgroup G1 can be taken about
  any of the three axes, each axis view is also solved inverted, and each
  of those six is also conjugated by a mirror reflection. A quick
  two-phase pass over all views gives an incumbent of at most 22 moves.
- **Resumable-lane improvement**: the phase-1 enumeration for every
  (view, phase-1 length) pair is an explicit-stack, resumable lane. An
  improvement loop pulls thin node slices from all lanes round-robin and
  tests each phase-1 endpoint's phase 2 immediately, with memoised
  phase-2 failures and endpoint deduplication.
- **Meet-in-the-middle deep attack**: the phase-1 target is a single
  point in (twist, flip, slice) coordinate space, so all canonical
  suffixes of length ≤ 6 into that point are precomputed once (with their
  preimage coordinates, radix-sorted; ~8.3M entries). A forward search
  then walks only to depth 8 and joins on the coordinate triple,
  enumerating exactly the same endpoint set as a full depth-14
  enumeration at a fraction of the cost (verified set-equal against the
  full enumeration). Endpoints are tested in ascending phase-2
  lower-bound order. The longest cubes are attacked at (best − 1) with a
  bounded node budget each.
- **Determinism**: the search is budgeted purely by node counts (320M
  lane nodes + 15M attack nodes for the set). The program never reads
  the clock, the network, or anything outside the input/output
  directories and its own repository files, so two executions on the
  same set write byte-identical solutions.

## Practice-set result (kit's own scorer)

| | score | lengths (par in brackets) |
|---|---|---|
| house baseline two-phase 1.0.0 | 564,967 | 21, 22, 22, 22, 22, 22, 22, 22, 22, 21 |
| this entry | **751,572** | 16 (14), 19 (15), 18 (14), 15 (14), 17 (16), 19 (14), 20 (14), 19 (15), 19 (16), 17 (15) |

Runtime on the practice set: ~40 s of the 60 s wall (1 CPU), all 10
instances answered, two runs byte-identical.

## Layout

- `main.ts` — loader + driver/file IO (2.6 KB).
- `solver.br` — the solver source, Brotli-compressed (9.5 KB;
  44.9 KB decompressed).
- `LICENSE` — MIT.
