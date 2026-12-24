# Eigen reference test

Checks `eigen_solve` against closed forms and Apple Accelerate's LAPACK on 303 upper Hessenberg matrices of order 3 to 20.

```sh
bun eigen/reference/run.ts --self-test
bun eigen/reference/run.ts [extra clang link flags]
```

`--self-test` needs no Blood build. It links [`stand_in.c`](stand_in.c), a `dhseqr` solver, then injects 13 faults and requires the intended check to catch each one. The plain run links `eigen/build/libeigen.a` and compiles against `eigen/build/eigen.h` when that exists. Exit 0 is a pass. In the plain run, exit 1 also covers a failed build or link, and exit 2 means LAPACK failed its own check.

## Matrices

| Family | Truth |
| --- | --- |
| Tridiagonal Toeplitz, real and complex spectra | `d + 2 sqrt(st) cos(k pi / (n + 1))` [1] |
| Companions of `x^n - 1` and `x^n + 1` | Roots of unity and of minus one |
| Sylvester-Kac | `-(n-1), -(n-3), ..., n-1` [2] |
| Integer companions, simple and repeated roots | The roots |
| `[B, BX - XB; 0, B]` with `B` cyclic | Each eigenvalue of `B` twice, with no Jordan block |
| Banded Toeplitz, sign-flipped Grcar, seeded random | `dgeev` |

All have a unit subdiagonal except Sylvester-Kac and the one zero that splits the block matrices. A Hessenberg matrix with no zero on its subdiagonal has only one eigenvector per eigenvalue, so repeated roots in a companion are always defective.

The cyclic matrices need exceptional shifts. The matrix is orthogonal and its trailing 2 by 2 block gives zero shifts, so a plain Francis step returns the same matrix forever.

## Tolerance

Let `u = n * 2^-52 * ||A||_F`. A backward stable solver returns the eigenvalues of `A + E` with `||E||` a modest multiple of `u` [3]. The limit is 20 because LAPACK's own nonsymmetric tests accept residuals up to 20 in units of `n * ulp * ||A||` [4][5]. LAPACK uses the 1-norm there. This test uses the Frobenius norm.

- **count**: the disk around each true eigenvalue, reaching halfway to its nearest neighbour, holds exactly its multiplicity. This also checks conjugacy, since both halves of a pair have their own disk.
- **mean**: the average in each disk is within `20 u / s`. `s` is the reciprocal condition number of that cluster from `zgeesx` [6]. The average stays well conditioned when a defective eigenvalue scatters like `u^(1/m)`.
- **backward**: `sigma_min(A - zI) <= 20 u` for each returned `z`, which is the size of the smallest change to `A` that makes `z` exact. It bounds the scatter without a guessed tolerance.

A matrix whose limit is not 1000 times smaller than its eigenvalue gaps stops the run as a broken harness.

The test also fails on a changed input, a write outside `out`, a crash, or a case that takes over two seconds.

## Contract assumptions

- A short `matrix` or `out` length returns 0, and so does a NaN or infinite entry.
- Order of the eigenvalues is free.
- Bitwise conjugate pairs are counted in the summary and are not required.
- Orders below 3 or above 20, oversized `out`, null pointers and entries below the subdiagonal are not tested.

## Sources

1. Noschese, Pasquini, Reichel, [Tridiagonal Toeplitz matrices](https://www.math.kent.edu/~reichel/publications/toep3.pdf), equation 4.
2. Taussky, Todd, Another look at a matrix of Mark Kac, Linear Algebra Appl. 150 (1991) 341-360. Cited from [Dyachenko, Tyaglov](https://arxiv.org/pdf/2109.10771). The original was not read. `dgeev` agrees with the formula at every order tested.
3. LAPACK Users' Guide, [error bounds overview](https://netlib.org/lapack/lug/node93.html).
4. LAPACK [`dchkhs.f`](https://github.com/Reference-LAPACK/lapack/blob/master/TESTING/EIG/dchkhs.f), tests 1, 3 and 5.
5. LAPACK [`nep.in`](https://github.com/Reference-LAPACK/lapack/blob/master/TESTING/nep.in), threshold 20.0.
6. LAPACK [`zgeesx.f`](https://github.com/Reference-LAPACK/lapack/blob/master/SRC/zgeesx.f), `RCONDE`.
