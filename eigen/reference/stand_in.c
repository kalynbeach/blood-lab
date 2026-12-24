#include <Accelerate/Accelerate.h>
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

enum { MAX_N = 20 };

uint32_t eigen_solve(uint32_t n, const double *matrix, size_t len, double *out, size_t out_len) {
  const char *setting = getenv("EIGEN_FAULT");
  const char *fault = setting ? setting : "";
#define FAULT(name) (strcmp(fault, name) == 0)
  if (!FAULT("trusting")) {
    if (n == 0 || n > MAX_N || len != (size_t)n * n || out_len != 2 * (size_t)n) return 0;
    for (size_t i = 0; i < len; i++)
      if (!isfinite(matrix[i])) return 0;
  }
  if (FAULT("refusing")) return 0;
  if (FAULT("stalling")) pause();
  if (FAULT("trapping")) __builtin_trap();

  __LAPACK_int order = (__LAPACK_int)n, one = 1, info, room = 64 * MAX_N;
  double h[MAX_N * MAX_N], re[MAX_N], im[MAX_N], work[64 * MAX_N];
  for (uint32_t i = 0; i < n; i++)
    for (uint32_t j = 0; j < n; j++)
      h[j * n + i] = i > j + 1 ? 0 : FAULT("transposed") ? matrix[j * n + i] : matrix[i * n + j];
  dhseqr_("E", "N", &order, &one, &order, h, &order, re, im, NULL, &one, work, &room, &info);
  if (info != 0 && !FAULT("trusting")) return 0;

  if (FAULT("drifting")) re[0] += 1e-11;
  if (FAULT("repeating")) re[1] = re[0], im[1] = im[0];
  if (FAULT("one-sided"))
    for (uint32_t i = 0; i < n; i++) im[i] = fabs(im[i]);
  if (FAULT("spreading")) re[0] += 1e-2, re[1] -= 1e-2;
  if (FAULT("undefined")) re[0] = NAN;
  for (uint32_t i = 0; i < n && 2 * i + 1 < out_len; i++) {
    out[2 * i] = FAULT("swapped") ? im[i] : re[i];
    out[2 * i + 1] = FAULT("swapped") ? re[i] : im[i];
  }
  if (FAULT("overrunning")) out[out_len] = 0;
  if (FAULT("mutating")) ((double *)matrix)[0] += 1;
  return 1;
}
