# Advanced application: Canary variable
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/canary-variable.R
#
# Research question: after weighting an online poll to age, can a held-back
#   variable with a known population value (past vote) warn us that the
#   target estimate is still biased?
# Design: 300 simulated polls from a population of 100,000 in which response
#   depends on age and on a hidden trait (engagement) whose strength varies
#   from poll to poll; past vote and the target opinion both depend on
#   engagement.
# Estimands: the target opinion's population share; the canary's (past vote)
#   population share, which is known.
# Assumptions: weighting uses age only; engagement is unobserved; the canary
#   is related to engagement.
# Model: post-stratification weights to the known age distribution.
# Evaluation: across polls, the correlation between the canary's error and
#   the target's error, and how well a simple rule ("distrust the poll if the
#   canary is off by more than 3 points") flags polls with large target error.

set.seed(117)
N <- 100000
old <- rbinom(N, 1, 0.5)
engaged <- rnorm(N)
target <- rbinom(N, 1, plogis(-0.2 + 0.4 * old + 0.8 * engaged))
canary <- rbinom(N, 1, plogis(0.3 * old + 1.0 * engaged))
truth_t <- mean(target)
truth_c <- mean(canary)

one_poll <- function() {
  h <- runif(1, 0, 0.4)
  p_resp <- plogis(-4 + 0.8 * old + h * engaged)
  r <- runif(N) < p_resp
  w <- ifelse(old[r] == 1, 0.5 / mean(old[r]), 0.5 / mean(1 - old[r]))
  c(target = sum(w * target[r]) / sum(w) - truth_t,
    canary = sum(w * canary[r]) / sum(w) - truth_c, n = sum(r))
}
res <- t(replicate(300, one_poll()))
flag <- abs(res[, "canary"]) > 0.03
bad <- abs(res[, "target"]) > 0.03

cat(sprintf("Respondents per poll (median): %.0f\n", median(res[, "n"])))
cat(sprintf("Correlation of canary and target errors: %.2f\n",
  cor(res[, "canary"], res[, "target"])))
cat(sprintf("Polls with target error > 3 points: %d of 300\n", sum(bad)))
cat(sprintf("  flagged by the canary: %d; false alarms: %d\n",
  sum(flag & bad), sum(flag & !bad)))

plot(res[, "canary"], res[, "target"], pch = 19, cex = 0.6,
  xlab = "Canary error after weighting", ylab = "Target error",
  main = "Canary variable")
abline(h = 0, v = 0, lty = 3)

# Interpretation
cat("\nBecause the canary shares the hidden selection, its visible error",
  "tracks the target's\ninvisible one. A canary unrelated to how people",
  "end up in the sample would pass\nevery time and tell you nothing.\n")
