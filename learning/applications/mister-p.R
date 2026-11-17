# Advanced application: Mister P
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/mister-p.R
#
# Research question: from a national opt-in survey that over-represents young
#   people, estimate support for a policy in each of 30 states.
# Design: a simulated population of 30 states x 3 age groups with known cell
#   sizes; 200 surveys of 1,500 respondents each, with response rates that
#   fall with age.
# Estimand: support in each state, averaged over its real age mix.
# Assumptions: support depends on state and age only (no selection within
#   cells); state effects are normal on the logit scale; cell sizes are
#   known from a census.
# Model: (1) raw state means; (2) poststratification of cell means without
#   pooling; (3) MRP: a logistic regression with age effects and state
#   effects, the state effects partially pooled toward zero by an empirical
#   Bayes step, then poststratified.
# Evaluation: RMSE of the 30 state estimates against the truth.

set.seed(1)
S <- 30
ages <- c("18-34", "35-64", "65+")
age_eff <- c(0.6, 0, -0.6)
state_eff <- rnorm(S, 0, 0.4)
pop <- matrix(round(runif(S * 3, 2e4, 2e5)), S, 3)
p_cell <- plogis(outer(state_eff, age_eff, "+"))
truth <- rowSums(pop * p_cell) / rowSums(pop)
resp <- c(0.6, 0.3, 0.1)  # relative response rates by age

one_survey <- function(n = 1500) {
  w <- as.vector(pop * rep(resp, each = S))
  cell <- sample(S * 3, n, replace = TRUE, prob = w)
  st <- (cell - 1) %% S + 1
  ag <- (cell - 1) %/% S + 1
  y <- rbinom(n, 1, p_cell[cbind(st, ag)])
  raw <- tapply(y, factor(st, 1:S), mean)
  # Poststratification without pooling (empty cells fall back to the state)
  cm <- tapply(y, list(factor(st, 1:S), factor(ag, 1:3)), mean)
  cm[is.na(cm)] <- matrix(raw, S, 3)[is.na(cm)]
  ps <- rowSums(pop * cm) / rowSums(pop)
  # MRP: logistic regression, then shrink the state effects
  fit <- glm(y ~ factor(ag) + factor(st, 1:S) - 1, family = binomial)
  b <- coef(fit)
  v <- diag(vcov(fit))
  st_b <- c(0, b[grep("st", names(b))])
  st_v <- c(0, v[grep("st", names(v))])
  st_b[!is.finite(st_b)] <- 0
  tau2 <- max(0.01, var(st_b) - mean(st_v))
  shrunk <- mean(st_b) + tau2 / (tau2 + st_v) * (st_b - mean(st_b))
  shrunk[1] <- mean(st_b) + tau2 / (tau2 + mean(st_v)) * (0 - mean(st_b))
  eta <- outer(shrunk, b[1:3], "+")
  mrp <- rowSums(pop * plogis(eta)) / rowSums(pop)
  rmse <- function(e) sqrt(mean((e - truth)^2, na.rm = TRUE))
  c(raw = rmse(raw), ps = rmse(ps), mrp = rmse(mrp))
}
res <- colMeans(t(replicate(200, one_survey())))

cat(sprintf("RMSE of 30 state estimates (percentage points):\n"))
cat(sprintf("  raw state means          %.1f\n", 100 * res["raw"]))
cat(sprintf("  poststratified, unpooled %.1f\n", 100 * res["ps"]))
cat(sprintf("  MRP                      %.1f\n", 100 * res["mrp"]))

# Interpretation
cat("\nRaw means inherit the survey's age skew; poststratification fixes",
  "the skew but is noisy\nin small cells; MRP fixes the skew and borrows",
  "strength across states. It still relies\non no selection within cells",
  "(see the groovy grandma problem and canary variables).\n")
