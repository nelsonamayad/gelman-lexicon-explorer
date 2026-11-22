# Advanced application: The Garden of Forking Paths
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/garden-of-forking-paths.R
#
# Research question: an analyst has one dataset with no true effect and
#   makes reasonable, data-dependent choices (which outcome, which subgroup,
#   whether to adjust for a covariate) without running multiple tests. How
#   often does that single reported test come out significant, compared with
#   a preregistered test and with fishing over all 12 combinations?
# Design: simulated datasets of 200 people with two correlated outcomes, a
#   binary subgroup variable and one covariate; the treatment has no effect.
# Estimand: the treatment effect, which is zero for every outcome.
# Assumptions: three analysts on each dataset: (1) preregistered (outcome 1,
#   everyone, unadjusted); (2) forking paths (runs one test, chosen from
#   raw differences without looking at p-values: pick the outcome with the
#   larger raw difference, focus on a subgroup if its difference is more
#   than twice the other's, and adjust for x if the adjusted estimate looks
#   larger); (3) fishing (runs all 12 regressions and reports min p-value).
# Model: least squares, with and without the covariate.
# Evaluation: false-positive rates of the three analysts over 2,000 null
#   datasets.

set.seed(44)
reps <- 2000
n <- 200

diff_mean <- function(y, z) mean(y[z == 1]) - mean(y[z == 0])

one_dataset <- function() {
  z <- rep(0:1, each = n / 2)
  g <- rbinom(n, 1, 0.5)
  x <- rnorm(n)
  y1 <- 0.5 * x + rnorm(n)
  y2 <- 0.3 * x + 0.5 * y1 + rnorm(n)

  # 1. Preregistered: one fixed test
  p_pre <- summary(lm(y1 ~ z))$coefficients[2, 4]

  # 2. Forking paths: one test, chosen by looking at the data (no p-values)
  y_ch <- if (abs(diff_mean(y2, z)) > abs(diff_mean(y1, z))) y2 else y1
  d0 <- abs(diff_mean(y_ch[g == 0], z[g == 0]))
  d1 <- abs(diff_mean(y_ch[g == 1], z[g == 1]))
  keep <- if (d1 > 2 * d0) g == 1 else if (d0 > 2 * d1) g == 0 else rep(TRUE, n)
  est_raw <- abs(diff_mean(y_ch[keep], z[keep]))
  fit_adj <- lm(y_ch[keep] ~ z[keep] + x[keep])
  use_adj <- abs(coef(fit_adj)[2]) > est_raw
  fit_fork <- if (use_adj) fit_adj else lm(y_ch[keep] ~ z[keep])
  p_fork <- summary(fit_fork)$coefficients[2, 4]

  # 3. Fishing: all 12 combinations tested, smallest p-value reported
  p_all <- c()
  for (y in list(y1, y2)) {
    for (k in list(rep(TRUE, n), g == 1, g == 0)) {
      for (adj in c(FALSE, TRUE)) {
        f <- if (adj) lm(y[k] ~ z[k] + x[k]) else lm(y[k] ~ z[k])
        p_all <- c(p_all, summary(f)$coefficients[2, 4])
      }
    }
  }
  c(prereg = p_pre, forked = p_fork, fished = min(p_all))
}
res <- t(replicate(reps, one_dataset()))

cat("Analyses available in the garden: 12 (2 outcomes x 3 samples x",
  "2 models)\n")
cat(sprintf("False-positive rate, preregistered (1 fixed test):   %.1f%%\n",
  100 * mean(res[, "prereg"] < 0.05)))
cat(sprintf("False-positive rate, forking paths (1 chosen test):  %.1f%%\n",
  100 * mean(res[, "forked"] < 0.05)))
cat(sprintf("False-positive rate, fishing (best of all 12 tests): %.1f%%\n",
  100 * mean(res[, "fished"] < 0.05)))

# Interpretation
cat("\nThe forking-paths analyst runs only one test and never checks the",
  "other 11 p-values,\nyet the false-positive rate still jumps well above",
  "5% because the data suggested\nwhich path to take. Fishing (testing all",
  "12 and keeping the best) is higher still.\nPreregister the main",
  "analysis, or report all reasonable analyses (a multiverse).\n")
