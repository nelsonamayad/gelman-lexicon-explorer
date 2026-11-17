# Advanced application: The Edlin Factor
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/edlin-factor.R
#
# Research question: by how much should a published estimate be scaled down
#   to predict the true effect, or the result of a replication?
# Design: a simulated literature. True effects vary across studies; studies
#   are noisy; only significant estimates are published.
# Estimand: the Edlin factor, E[theta | published estimate] / estimate,
#   estimated as the least-squares slope of the truth on the published
#   estimate (no intercept).
# Assumptions: theta ~ N(0, tau^2) with tau = 0.2; each study's standard error
#   is 0.15; publication requires |estimate / se| > 1.96.
# Model: estimate ~ N(theta, se^2); the Bayesian answer without selection is
#   the shrinkage factor tau^2 / (tau^2 + se^2).
# Evaluation: compare the Edlin factor among published studies with the
#   shrinkage factor, and check how well scaled estimates predict a
#   replication.

set.seed(51)
k <- 200000
tau <- 0.2
se <- 0.15
theta <- rnorm(k, 0, tau)
est <- rnorm(k, theta, se)
pub <- abs(est / se) > qnorm(0.975)
replication <- rnorm(k, theta, se)

edlin <- sum(theta[pub] * est[pub]) / sum(est[pub]^2)
shrink <- tau^2 / (tau^2 + se^2)
rmse <- function(pred) sqrt(mean((replication[pub] - pred)^2))

cat(sprintf("Published share: %.0f%%\n", 100 * mean(pub)))
cat(sprintf("Edlin factor among published estimates: %.2f\n", edlin))
cat(sprintf("Normal-normal shrinkage factor:         %.2f\n", shrink))
cat(sprintf("Error predicting a replication: raw %.3f, scaled %.3f\n",
  rmse(est[pub]), rmse(edlin * est[pub])))

# Interpretation
cat("\nThe two factors agree: selection on the estimate doesn't change what",
  "a given estimate says\nabout theta; it decides which estimates you get",
  "to see, and those are the large ones.\n")
cat("\nHere a published estimate should be scaled to about",
  round(100 * edlin), "percent of its value.\nThe factor depends on the",
  "ratio of true-effect spread to study noise, so estimate it\nfor your",
  "field (from replications or a hierarchical model) rather than",
  "borrowing a number.\n")
