# Advanced application: Multiple Comparisons
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/multiple-comparisons.R
#
# Research question: with 30 schools' estimated program effects, how should
#   you estimate each school's effect, and which differences can you trust?
# Design: simulated studies of 30 groups whose true effects vary modestly.
# Estimand: each group's true effect theta_j.
# Assumptions: theta_j ~ N(mu, tau^2) with mu = 0.1 and tau = 0.1; each
#   group's estimate has standard error 0.2.
# Model: no pooling (each estimate alone), complete pooling (the overall
#   mean), and partial pooling (empirical Bayes: tau estimated by the method
#   of moments, each estimate shrunk toward the mean).
# Evaluation: RMSE for the 30 effects, and how many pairwise differences are
#   declared significant with the wrong sign (Type S claims), over 500
#   replications.

set.seed(25)
J <- 30
mu <- 0.1
tau <- 0.1
se <- 0.2
reps <- 500

one_rep <- function() {
  theta <- rnorm(J, mu, tau)
  y <- rnorm(J, theta, se)
  tau2_hat <- max(0, var(y) - se^2)
  w <- tau2_hat / (tau2_hat + se^2)
  partial <- mean(y) + w * (y - mean(y))
  post_sd <- sqrt(w * se^2 + (1 - w) * se^2 / J)
  rmse <- function(e) sqrt(mean((e - theta)^2))
  pairs <- combn(J, 2)
  d_true <- theta[pairs[1, ]] - theta[pairs[2, ]]
  d_raw <- y[pairs[1, ]] - y[pairs[2, ]]
  d_pp <- partial[pairs[1, ]] - partial[pairs[2, ]]
  sig_raw <- abs(d_raw) > 1.96 * sqrt(2) * se
  sig_pp <- abs(d_pp) > 1.96 * sqrt(2) * post_sd
  c(none = rmse(y), complete = rmse(rep(mean(y), J)),
    partial = rmse(partial),
    wrong_raw = sum(sig_raw & sign(d_raw) != sign(d_true)),
    wrong_pp = sum(sig_pp & sign(d_pp) != sign(d_true)),
    claims_raw = sum(sig_raw), claims_pp = sum(sig_pp))
}
res <- colMeans(t(replicate(reps, one_rep())))

cat(sprintf("RMSE: no pooling %.3f, complete pooling %.3f, partial %.3f\n",
  res["none"], res["complete"], res["partial"]))
cat(sprintf(paste0("Significant pairwise differences per study: ",
  "raw %.1f (%.1f wrong sign), partial pooling %.1f (%.1f wrong sign)\n"),
  res["claims_raw"], res["wrong_raw"], res["claims_pp"], res["wrong_pp"]))

# Interpretation
cat("\nOn average, partial pooling estimates the groups better than either",
  "extreme, and it makes\nfar fewer confident claims of the wrong sign,",
  "without any",
  "multiple-comparison correction:\nthe model already accounts for the",
  "noise in each comparison.\n")
