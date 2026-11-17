# Advanced application: 16
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/sixteen.R
#
# Research question: a trial is powered at 80% for a main effect of 0.25 sd.
#   How well can it estimate an interaction (a difference in the effect
#   between men and women) half as large as the main effect?
# Design: simulated two-arm trials with a balanced binary moderator.
# Estimand: the main effect (average treatment effect) and the interaction
#   (effect among women minus effect among men).
# Assumptions: outcome sd 1; equal group sizes; true main effect 0.25 and
#   true interaction 0.125.
# Model: least squares with treatment, moderator and their product.
# Evaluation: standard errors and power for both estimands, by simulation
#   and from the formulas se_int = 2 se_main, power with n multiplied by 16.

set.seed(16)
main <- 0.25
inter <- 0.125
n <- 2 * ceiling(2 * ((qnorm(0.975) + qnorm(0.8)) / main)^2)  # total n
reps <- 2000

one_trial <- function(n) {
  z <- rep(0:1, length.out = n)
  w <- rep(c(0, 0, 1, 1), length.out = n)
  y <- main * z + inter * (z * (w - 0.5)) + rnorm(n)
  fit <- summary(lm(y ~ z * I(w - 0.5)))$coefficients
  c(main = fit["z", 1], main_se = fit["z", 2],
    int = fit["z:I(w - 0.5)", 1], int_se = fit["z:I(w - 0.5)", 2])
}
res <- t(replicate(reps, one_trial(n)))
pw <- function(est, se) mean(abs(est / se) > qnorm(0.975))

cat("Total sample size for 80% power on the main effect:", n, "\n")
cat(sprintf("Main effect: se %.3f, power %.0f%%\n",
  mean(res[, "main_se"]), 100 * pw(res[, "main"], res[, "main_se"])))
cat(sprintf("Interaction: se %.3f (%.1f times the main se), power %.0f%%\n",
  mean(res[, "int_se"]), mean(res[, "int_se"]) / mean(res[, "main_se"]),
  100 * pw(res[, "int"], res[, "int_se"])))
cat("Sample size needed for 80% power on the interaction:",
  n * 16, "(16 times as many)\n")

# Interpretation
cat("\nThe interaction's standard error is twice the main effect's, and",
  "it is half as large,\nso it needs 16 times the sample size. A trial sized",
  "for the main effect can't detect it;\nsignificant interactions from such",
  "trials are mostly noise, so report them as exploratory.\n")
