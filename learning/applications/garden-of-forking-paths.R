# Advanced application: The Garden of Forking Paths
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/garden-of-forking-paths.R
#
# Research question: an analyst has one dataset with no true effect and
#   makes reasonable, data-dependent choices (which outcome, which subgroup,
#   whether to adjust for a covariate). How often does the reported result
#   come out significant?
# Design: simulated datasets of 200 people with two outcomes, a binary
#   subgroup variable and one covariate; the treatment has no effect.
# Estimand: the treatment effect, which is zero for every outcome.
# Assumptions: the analyst reports one analysis, chosen because it "looks
#   right" after seeing the data: here, the one with the smallest p-value
#   among 2 outcomes x 3 samples (all, subgroup A, subgroup B) x 2 models.
# Model: least squares, with and without the covariate.
# Evaluation: false-positive rate of the preregistered analysis (outcome 1,
#   everyone, unadjusted) versus the data-dependent one.

set.seed(44)
reps <- 2000
n <- 200

one_dataset <- function() {
  z <- rep(0:1, each = n / 2)
  g <- rbinom(n, 1, 0.5)
  x <- rnorm(n)
  y1 <- 0.5 * x + rnorm(n)
  y2 <- 0.3 * x + 0.5 * y1 + rnorm(n)
  p <- c()
  for (y in list(y1, y2)) {
    for (keep in list(rep(TRUE, n), g == 1, g == 0)) {
      for (adj in c(FALSE, TRUE)) {
        f <- if (adj) lm(y[keep] ~ z[keep] + x[keep]) else lm(y[keep] ~ z[keep])
        p <- c(p, summary(f)$coefficients[2, 4])
      }
    }
  }
  c(prereg = p[1], forked = min(p))
}
res <- t(replicate(reps, one_dataset()))

cat("Analyses available to the analyst: 12 (2 outcomes x 3 samples x",
  "2 models)\n")
cat(sprintf("False-positive rate, preregistered analysis: %.1f%%\n",
  100 * mean(res[, "prereg"] < 0.05)))
cat(sprintf("False-positive rate, best-looking analysis:  %.1f%%\n",
  100 * mean(res[, "forked"] < 0.05)))

# Interpretation
cat("\nNo one ran 12 tests and hid 11: each dataset suggests its own",
  "analysis. Because the\nanalyses are correlated, the rate is well below",
  "1 - 0.95^12, but still far above 5%.\nPreregister the main analysis,",
  "or report all reasonable analyses (a multiverse).\n")
