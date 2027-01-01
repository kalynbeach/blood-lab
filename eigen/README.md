# Eigen

Explore eigenvalue distributions of small real Bohemian matrices. Drag to pan and scroll to zoom into a filament. Change the light while the computation runs. Save a recipe to revisit a view, or export a square PNG once the run finishes.

## Run

Use Blood 0.0.30, Bun and the Xcode command-line tools (Apple Clang 17 or newer) on Apple silicon with macOS 15 or later. The web build uses LLVM 22’s `wasm-ld`. Set `BLOOD_WASM_LD` if it lives outside `/opt/homebrew/opt/lld@22/bin`. Both builds use the repository’s copy of Departure Mono with its OFL license.

From the repository root, build either host or run `bun eigen/build.ts` for both.

```sh
bun eigen/build.ts mac
open eigen/build/Eigen.app
```

```sh
bun eigen/build.ts web
bun eigen/web/serve.ts
```

Open [127.0.0.1:4581](http://127.0.0.1:4581). The server binds to loopback. Set `EIGEN_PORT` to change the port. The app only needs the static files in `web/dist`, served over HTTP with the WebAssembly MIME type. No server computes the picture.

## First session

1. Watch **Compass** emerge. It samples 100,000 order-18 tridiagonal matrices with a zero diagonal. The other two bands have 34 independent signs, so there are 2³⁴ possible matrices.
2. Choose **Blue hour** from the title menu. Double-click the inner edge of the ring. Drag along it, change the palette, then compare Log, Root and Linear light transfer.
3. For a small exhaustive run, set Companion to order 5 with a free diagonal and signs. All 32 matrices fit. The seed control turns off.
4. **Save recipe** stores a thumbnail, matrix settings, budget, seed, camera and light. A recipe replays the requested run, including any work left at save time. The Mac library lives in `~/Library/Application Support/lab.blood.eigen/Studies`. Web storage belongs to the current browser and origin. Use the Library’s JSON controls to move a recipe between hosts. Right-click a saved study on Mac to move it to the Trash. On the web, choose Remove and confirm.
5. **Export PNG** renders the current square directly from retained roots at 1024, 2048, 3000 or 4096 pixels. The 3000 setting covers ten inches at 300 pixels per inch. Output is an opaque 8-bit RGB image in a PNG container. Set the physical print size in the print application. A single-color preview or print blocks export. Reset the view or adjust exposure to reveal the distribution.

Click the art to focus it. Use arrow keys to pan, `+` or `-` to zoom, `0` to reset the camera and Space to pause or resume. On the web, `F` hides the interface and `L` opens the library. On Mac, use Shift-Command-F and Command-L. Escape leaves focus mode. No transition animation is required for navigation.

## What the dots mean

Real values increase to the right and imaginary values increase upward. Each solved matrix contributes all its eigenvalues with multiplicity, including both halves of a complex conjugate pair. The picture clips to the viewport. Reset returns to the family’s starting scale, which can crop outliers.

The four entry sets are ±1, −1/0/1, 0/1 and ±1/±2. Only the free entries draw from the set. Structural zeros, a fixed unit subdiagonal and the optional zero main diagonal take precedence.

| Family | Free entries before a zero-diagonal constraint |
| --- | --- |
| Hessenberg | Upper triangle including the diagonal. The subdiagonal is +1. |
| Toeplitz | One value per upper diagonal including the main diagonal. The subdiagonal is +1. |
| Tridiagonal | Independent entries on three central diagonals. |
| Companion | Last column. The subdiagonal is +1. |
| Circulant | First row. Each following row shifts right by one. |

For an alphabet of size k and m free choices, the population has kᵐ matrices. If the budget covers the population, Eigen enumerates the base-k digits of every index. Otherwise it draws uniformly with replacement using seeded SplitMix64 and rejection before reduction. Batch boundaries do not change the sequence. Enumeration describes matrix coverage. All eigenvalues are floating-point approximations.

## Blood packages

This folder has its own Blood workspace. Run Blood commands inside it.

- [spectrum](spectrum/solve.blood) takes a mutable, row-major, real upper Hessenberg matrix and writes interleaved real and imaginary components. Orders 2 through 20 use implicit double-shift QR with direct 1×1 and 2×2 blocks. Deflation zeros the coupling before working on the smaller block. Every tenth sweep varies the exceptional shift to break cycles. A block that fails to deflate in 120 sweeps rejects that matrix. Nonfinite results also count as failures. Failed matrices contribute no points. Clustered or defective roots can split under roundoff even when a solve succeeds.
- [studio](studio/ensemble.blood) builds the matrix pattern once, advances the experiment in batches and retains accepted roots. Circulants use the discrete Fourier transform of the first row. [Density](studio/density.blood) deposits 256 integer units per point across four adjacent bins. A separable triangular filter preserves point visibility at print sizes. The kernel gets progressively narrower and dimmer as the expected root count rises from 256 to 65,536. Larger runs use the same base kernel. Transfer and exposure operate on density, so colors need no new solves.
- [eigen](bridge/exports.blood) exports the same handle API for a static library and Wasm. One dedicated thread owns the Mac handle. A module worker owns the browser handle. A population change replaces a run. A camera change reprojects existing roots. The browser keeps one batch in flight and drops superseded revisions. The Mac cancels work between batches.

The budget tops out at 500,000 matrices. At order 20 that permits ten million roots or 160 MB of f64 coordinates. Root buffers use a fixed set of capacities so the runtime can reuse large allocations across budget changes. One padded 4096-square histogram takes about 68 MB and its RGBA buffer another 67 MB. Allow extra room for cached allocations, image copies and PNG encoding. Neither implementation stores a matrix per sample.

The [Bohemian gallery](https://www.bohemianmatrices.com/gallery/) inspired the project. The counts and pixels come from the local computations. See [Chan et al. on upper Hessenberg Toeplitz families](https://arxiv.org/abs/1809.10664), [Francis on QR](https://doi.org/10.1093/comjnl/4.4.332), [Ahues and Tisseur on deflation](https://netlib.org/lapack/lawnspdf/lawn122.pdf) and [Gray on circulants](https://www-ee.stanford.edu/~gray/toeplitz.html).

## Verify

From the repository root, the following checks build both hosts, compare the solver to known spectra and Accelerate, and drive the applications without bringing up a window.

```sh
(cd eigen && blood check && blood test && blood lint)
bun eigen/build.ts
bun eigen/reference/run.ts
eigen/build/Eigen.app/Contents/MacOS/Eigen --proof eigen/proof/mac
(cd eigen/web && bun install --frozen-lockfile)
bun eigen/web/check.js --compare-mac
```

The web check uses Playwright Core 1.58.0. It needs its Chromium headless shell installed, or `CHROMIUM_HEADLESS_SHELL` pointing at a compatible binary. Omit `--compare-mac` to run the browser check alone. With that option, the test decodes the 3000-square opening prints from both hosts and compares every channel. That check covers one recipe on the tested builds. Other platforms and compiler versions can round differently.

The browser test also checks the displayed coordinates after keyboard navigation and locates +i in a Chromium screenshot after zooming during a drag. The native `--proof` check sends events to an offscreen view and reads its drawing cache. It cannot verify window composition.

To repeat the two CI interaction checks after building, run these commands from the repository root.

```sh
bun eigen/web/check.js --smoke
eigen/build/Eigen.app/Contents/MacOS/Eigen --window-proof eigen/proof/window
```

Both checks use two order-2 companion matrices with a zero diagonal and roots ±1 and ±i. An off-center camera makes a vertical flip detectable. The browser smoke test checks +i against the pointer in the composited page after a keyboard pan, reset, zoom and drag. The Mac check keeps the titled window behind the desktop without activation. ScreenCaptureKit selects only Eigen's own window through `SCShareableContent.currentProcess`. The test sends synthetic events through the window and checks the position of +i within two pixels after zoom, drag, keyboard pan, resize, library replay and a 3000-square export.

The [web workflow](../.github/workflows/eigen-web.yml) runs the Blood checks once on Linux. The [Mac workflow](../.github/workflows/eigen-mac.yml) runs independently. Shared production Blood, build tooling and the icon affect both. Each host uses a different font format. Documentation and other applications' source changes skip both checks. The longer cross-host comparison stays local.

All checks use disposable libraries and write captures under `eigen/proof`. They skip system file panels and physical trackpad gestures. The bundle is signed ad hoc for local use. See the [independent reference checks](reference/README.md) for matrix construction, numerical tolerances and fault injection.
