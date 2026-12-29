#include <Accelerate/Accelerate.h>
#include <complex.h>
#include <float.h>
#include <math.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#ifdef EIGEN_HEADER
#include EIGEN_HEADER
#else
extern uint32_t eigen_solve(uint32_t n, const double *matrix, size_t len, double *out, size_t out_len);
#endif

enum { MAX_N = 20, GUARD = 8, SECONDS_PER_CASE = 2 };

static const double THRESHOLD = 20.0;
static const double SENTINEL = -7.25e77;

typedef double complex Complex;

typedef struct {
  Complex center;
  int size;
} Root;

typedef struct {
  Complex center;
  int size;
  double radius;
  double condition;
} Cluster;

typedef struct {
  char name[64];
  int n;
  double a[MAX_N * MAX_N];
  int clusters;
  Cluster cluster[MAX_N];
} Case;

typedef struct {
  const char *name;
  int cases;
  int failures;
  int exact_conjugates;
  double worst_mean;
  double worst_backward;
  double least_condition;
  char worst_mean_case[64];
  char worst_backward_case[64];
} Report;

static char running[96];
static uint64_t random_state;
static Complex selected_center;
static double selected_radius;

static void interrupted(int number) {
  const char *prefix = number == SIGALRM ? "FAIL timeout " : "FAIL crash ";
  write(STDOUT_FILENO, prefix, strlen(prefix));
  write(STDOUT_FILENO, running, strlen(running));
  write(STDOUT_FILENO, "\n", 1);
  _exit(1);
}

static void broken(const Case *c, const char *reason) {
  printf("BROKEN HARNESS %s: %s\n", c->name, reason);
  exit(2);
}

static void fail(Report *r, const char *check, const char *name, double observed, double limit) {
  r->failures++;
  printf("FAIL %s %s by %s: observed %.3g, limit %.3g\n", check, name, r->name, observed, limit);
}

static double *at(Case *c, int row, int column) { return &c->a[row * c->n + column]; }

static double frobenius(const Case *c) {
  double sum = 0;
  for (int i = 0; i < c->n * c->n; i++) sum += c->a[i] * c->a[i];
  return sqrt(sum);
}

static double unit(const Case *c) { return c->n * DBL_EPSILON * frobenius(c); }

static double uniform(void) {
  random_state += 0x9e3779b97f4a7c15u;
  uint64_t z = random_state;
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9u;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebu;
  z ^= z >> 31;
  return (double)(z >> 11) * 0x1p-52 - 1.0;
}

static Case hessenberg(const char *name, int n) {
  Case c = {.n = n};
  snprintf(c.name, sizeof c.name, "%s-%d", name, n);
  for (int i = 1; i < n; i++) *at(&c, i, i - 1) = 1;
  return c;
}

static void expect(Case *c, Complex center, int size) {
  c->cluster[c->clusters++] = (Cluster){.center = center, .size = size};
}

static Case tridiagonal(const char *name, int n, double diagonal, double super) {
  Case c = hessenberg(name, n);
  for (int i = 0; i < n; i++) {
    *at(&c, i, i) = diagonal;
    if (i + 1 < n) *at(&c, i, i + 1) = super;
    expect(&c, diagonal + 2 * csqrt(super) * cos((i + 1) * M_PI / (n + 1)), 1);
  }
  return c;
}

static Case cyclic(const char *name, int n, double corner) {
  Case c = hessenberg(name, n);
  *at(&c, 0, n - 1) = corner;
  for (int i = 0; i < n; i++) {
    double angle = (2 * i + (corner < 0 ? 1 : 0)) * M_PI / n;
    expect(&c, cos(angle) + I * sin(angle), 1);
  }
  return c;
}

static Case kac(int n) {
  Case c = hessenberg("kac", n);
  for (int i = 0; i < n; i++) {
    if (i > 0) *at(&c, i, i - 1) = n - i;
    if (i + 1 < n) *at(&c, i, i + 1) = i + 1;
    expect(&c, 2 * i - (n - 1), 1);
  }
  return c;
}

static Case companion(const char *name, int clusters, const Root *roots) {
  Complex p[MAX_N + 1] = {1};
  int n = 0;
  for (int k = 0; k < clusters; k++)
    for (int m = 0; m < roots[k].size; m++) {
      n++;
      for (int j = n; j > 0; j--) p[j] -= roots[k].center * p[j - 1];
    }
  Case c = hessenberg(name, n);
  for (int j = 0; j < n; j++) *at(&c, 0, j) = -creal(p[j + 1]);
  for (int k = 0; k < clusters; k++) expect(&c, roots[k].center, roots[k].size);
  return c;
}

static Case semisimple(int half) {
  Case c = hessenberg("semisimple", 2 * half);
  double x[MAX_N][MAX_N];
  *at(&c, half, half - 1) = 0;
  *at(&c, 0, half - 1) = 1;
  *at(&c, half, 2 * half - 1) = 1;
  for (int i = 0; i < half; i++)
    for (int j = 0; j < half; j++) x[i][j] = rint(uniform());
  for (int i = 0; i < half; i++)
    for (int j = 0; j < half; j++)
      *at(&c, i, half + j) = x[(i + half - 1) % half][j] - x[i][(j + 1) % half];
  for (int i = 0; i < half; i++) {
    double angle = 2 * i * M_PI / half;
    expect(&c, cos(angle) + I * sin(angle), 2);
  }
  return c;
}

static Case toeplitz(const char *name, int n, int bands, const double *band) {
  Case c = hessenberg(name, n);
  for (int i = 0; i < n; i++)
    for (int j = i; j < n && j - i < bands; j++) *at(&c, i, j) = band[j - i];
  return c;
}

static Case dense(int n) {
  Case c = hessenberg("random", n);
  for (int i = 0; i < n; i++)
    for (int j = i; j < n; j++) *at(&c, i, j) = uniform();
  return c;
}

static void lapack_dgeev(const Case *c, Complex *w) {
  __LAPACK_int n = c->n, one = 1, info, room = 64 * MAX_N;
  double a[MAX_N * MAX_N], re[MAX_N], im[MAX_N], work[64 * MAX_N];
  for (int i = 0; i < n; i++)
    for (int j = 0; j < n; j++) a[j * n + i] = c->a[i * n + j];
  dgeev_("N", "N", &n, a, &n, re, im, NULL, &one, NULL, &one, work, &room, &info);
  if (info != 0) broken(c, "dgeev did not converge");
  for (int i = 0; i < n; i++) w[i] = re[i] + I * im[i];
}

static __LAPACK_bool inside(__LAPACK_double_complex *w) {
  return cabs(*w - selected_center) < selected_radius;
}

static double cluster_condition(const Case *c, const Cluster *k) {
  __LAPACK_int n = c->n, found, info, room = 2 * MAX_N * MAX_N;
  Complex a[MAX_N * MAX_N], w[MAX_N], schur[MAX_N * MAX_N], work[2 * MAX_N * MAX_N];
  __LAPACK_bool flags[MAX_N];
  double real_work[MAX_N], condition, separation;
  for (int i = 0; i < n; i++)
    for (int j = 0; j < n; j++) a[j * n + i] = c->a[i * n + j];
  selected_center = k->center;
  selected_radius = k->radius;
  zgeesx_("V", "S", inside, "E", &n, a, &n, &found, w, schur, &n, &condition, &separation, work, &room,
          real_work, flags, &info);
  if (info != 0) broken(c, "zgeesx failed");
  if (found != k->size) broken(c, "zgeesx disagrees with the stated multiplicity");
  return condition;
}

static double smallest_singular_value(const Case *c, Complex shift) {
  __LAPACK_int n = c->n, one = 1, info, room = 64 * MAX_N;
  Complex a[MAX_N * MAX_N], work[64 * MAX_N];
  double s[MAX_N], real_work[5 * MAX_N];
  for (int i = 0; i < n; i++)
    for (int j = 0; j < n; j++) a[j * n + i] = c->a[i * n + j] - (i == j ? shift : 0);
  zgesvd_("N", "N", &n, &n, a, &n, s, NULL, &one, NULL, &one, work, &room, real_work, &info);
  if (info != 0) broken(c, "zgesvd did not converge");
  return s[n - 1];
}

static void prepare(Case *c) {
  if (c->clusters == 0) {
    Complex w[MAX_N];
    lapack_dgeev(c, w);
    for (int i = 0; i < c->n; i++) expect(c, w[i], 1);
  }
  int total = 0;
  for (int i = 0; i < c->clusters; i++) {
    double gap = INFINITY;
    for (int j = 0; j < c->clusters; j++)
      if (j != i) gap = fmin(gap, cabs(c->cluster[i].center - c->cluster[j].center));
    c->cluster[i].radius = gap / 2;
    c->cluster[i].condition = cluster_condition(c, &c->cluster[i]);
    if (THRESHOLD * unit(c) / c->cluster[i].condition > gap / 1000) broken(c, "clusters are not separated");
    total += c->cluster[i].size;
  }
  if (total != c->n) broken(c, "multiplicities do not sum to the order");
}

static int conjugate_closed(const Complex *w, int n) {
  int used[MAX_N] = {0};
  for (int i = 0; i < n; i++) {
    if (used[i]) continue;
    int partner = -1;
    for (int j = i; j < n && partner < 0; j++)
      if (!used[j] && creal(w[j]) == creal(w[i]) && cimag(w[j]) == -cimag(w[i])) partner = j;
    if (partner < 0) return 0;
    used[i] = used[partner] = 1;
  }
  return 1;
}

static void judge(Report *r, const Case *c, const Complex *w) {
  double scale = unit(c);
  r->cases++;
  r->exact_conjugates += conjugate_closed(w, c->n);
  for (int i = 0; i < c->clusters; i++) {
    const Cluster *k = &c->cluster[i];
    Complex sum = 0;
    int count = 0;
    for (int j = 0; j < c->n; j++)
      if (cabs(w[j] - k->center) < k->radius) {
        sum += w[j] - k->center;
        count++;
      }
    r->least_condition = fmin(r->least_condition, k->condition);
    if (count != k->size) {
      fail(r, "count", c->name, count, k->size);
      continue;
    }
    double ratio = cabs(sum / count) * k->condition / scale;
    if (!(ratio <= THRESHOLD)) fail(r, "mean", c->name, ratio, THRESHOLD);
    if (ratio > r->worst_mean) {
      r->worst_mean = ratio;
      strcpy(r->worst_mean_case, c->name);
    }
  }
  for (int j = 0; j < c->n; j++) {
    if (!isfinite(creal(w[j])) || !isfinite(cimag(w[j]))) {
      fail(r, "finite", c->name, creal(w[j]), 0);
      continue;
    }
    double ratio = smallest_singular_value(c, w[j]) / scale;
    if (!(ratio <= THRESHOLD)) fail(r, "backward", c->name, ratio, THRESHOLD);
    if (ratio > r->worst_backward) {
      r->worst_backward = ratio;
      strcpy(r->worst_backward_case, c->name);
    }
  }
}

static uint32_t call(Report *r, const char *name, uint32_t n, const double *matrix, size_t len, double *out,
                     size_t out_len) {
  double before[MAX_N * MAX_N], guarded[2 * MAX_N + 2 * GUARD];
  size_t total = sizeof guarded / sizeof *guarded, cells = len < MAX_N * MAX_N ? len : MAX_N * MAX_N;
  double input[MAX_N * MAX_N];
  memcpy(input, matrix, cells * sizeof *matrix);
  memcpy(before, input, cells * sizeof *matrix);
  for (size_t i = 0; i < total; i++) guarded[i] = SENTINEL;
  snprintf(running, sizeof running, "%s", name);
  alarm(SECONDS_PER_CASE);
  uint32_t status = eigen_solve(n, input, len, guarded + GUARD, out_len);
  alarm(0);
  if (memcmp(before, input, cells * sizeof *matrix) != 0) fail(r, "input", name, 1, 0);
  for (size_t i = 0; i < total; i++)
    if ((i < GUARD || i >= GUARD + out_len) && guarded[i] != SENTINEL) {
      fail(r, "bounds", name, (double)i - GUARD, (double)out_len);
      break;
    }
  memcpy(out, guarded + GUARD, out_len * sizeof *out);
  return status;
}

static void examine(Report *reference, Report *subject, Case c) {
  Complex w[MAX_N];
  double out[2 * MAX_N];
  prepare(&c);
  lapack_dgeev(&c, w);
  judge(reference, &c, w);
  uint32_t status = call(subject, c.name, (uint32_t)c.n, c.a, (size_t)(c.n * c.n), out, (size_t)(2 * c.n));
  if (status != 1) {
    subject->cases++;
    fail(subject, "status", c.name, status, 1);
    return;
  }
  for (int i = 0; i < c.n; i++) w[i] = out[2 * i] + I * out[2 * i + 1];
  judge(subject, &c, w);
}

static void refuse(Report *r, const char *name, uint32_t n, const double *matrix, size_t len, size_t out_len) {
  double out[2 * MAX_N];
  uint32_t status = call(r, name, n, matrix, len, out, out_len);
  if (status != 0) fail(r, "refusal", name, status, 0);
}

static void refusals(Report *r) {
  Case c = tridiagonal("refusal", 5, 2, 1);
  refuse(r, "short-matrix", 5, c.a, 24, 10);
  refuse(r, "short-output", 5, c.a, 25, 9);
  c.a[7] = NAN;
  refuse(r, "nan-entry", 5, c.a, 25, 10);
  c.a[7] = INFINITY;
  refuse(r, "infinite-entry", 5, c.a, 25, 10);
}

static void summarize(const Report *r) {
  printf("%-12s %d cases, %d failures, worst mean %.3f (%s), worst backward %.3f (%s), limit %.0f, "
         "least condition s %.2e, exact conjugates %d/%d\n",
         r->name, r->cases, r->failures, r->worst_mean, r->worst_mean_case, r->worst_backward,
         r->worst_backward_case, THRESHOLD, r->least_condition, r->exact_conjugates, r->cases);
}

int main(void) {
  Report reference = {.name = "dgeev", .least_condition = 1}, subject = {.name = "eigen_solve", .least_condition = 1};
  const double grcar[] = {1, -1, 1, -1}, decaying[] = {0.5, -0.75, 0.5, 0.25, -0.125, 0.0625};
  const int fatal[] = {SIGALRM, SIGABRT, SIGBUS, SIGFPE, SIGILL, SIGSEGV, SIGTRAP};
  for (size_t i = 0; i < sizeof fatal / sizeof *fatal; i++) signal(fatal[i], interrupted);
  setvbuf(stdout, NULL, _IOLBF, 0);

  for (int n = 3; n <= MAX_N; n++) {
    examine(&reference, &subject, tridiagonal("symmetric", n, 2, 1));
    examine(&reference, &subject, tridiagonal("nonsymmetric", n, -1, 1.5));
    examine(&reference, &subject, tridiagonal("complex-line", n, 0.5, -1));
    examine(&reference, &subject, cyclic("cyclic", n, 1));
    examine(&reference, &subject, cyclic("anticyclic", n, -1));
    examine(&reference, &subject, kac(n));
    examine(&reference, &subject, toeplitz("grcar", n, 4, grcar));
    examine(&reference, &subject, toeplitz("decaying", n, 6, decaying));
    for (int seed = 0; seed < 8; seed++) {
      random_state = (uint64_t)(1000 * n + seed);
      examine(&reference, &subject, dense(n));
    }
  }
  for (int half = 2; half <= MAX_N / 2; half++) {
    random_state = (uint64_t)half;
    examine(&reference, &subject, semisimple(half));
  }

  examine(&reference, &subject, companion("simple", 3, (Root[]){{1, 1}, {-2, 1}, {3, 1}}));
  examine(&reference, &subject,
          companion("mixed", 7,
                    (Root[]){{1 + 2 * I, 1}, {1 - 2 * I, 1}, {-1 + I, 1}, {-1 - I, 1}, {3, 1}, {-2, 1}, {0, 1}}));
  examine(&reference, &subject, companion("quartic", 1, (Root[]){{1, 4}}));
  examine(&reference, &subject, companion("double-triple", 2, (Root[]){{1, 2}, {-2, 3}}));
  examine(&reference, &subject, companion("double-pair", 3, (Root[]){{I, 2}, {-I, 2}, {2, 1}}));
  examine(&reference, &subject, companion("nilpotent", 1, (Root[]){{0, 6}}));

  refusals(&subject);
  summarize(&reference);
  summarize(&subject);
  if (reference.failures > 0) return 2;
  return subject.failures > 0;
}
