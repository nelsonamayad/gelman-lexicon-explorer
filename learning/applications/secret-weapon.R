# Advanced application: The Secret Weapon
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/secret-weapon.R
#
# Research question: has the association between income and conservative
#   voting changed across 14 election years?
# Design: simulated surveys of 800 voters in each year, with a true income
#   slope that rises steadily over time.
# Estimand: the income slope (on the logit scale) in each year.
# Assumptions: within each year, a logistic regression of vote on
#   standardized income and an age control is adequate; years are
#   independent samples.
# Model: the secret weapon fits the same regression separately to each year
#   and plots the 14 estimates with their standard errors, in time order.
# Evaluation: compare the year-by-year estimates with the true slopes, the
#   coverage of their 95% intervals, and a single pooled model that hides
#   the trend.

set.seed(2)
years <- seq(1960, 2012, by = 4)
true_slope <- seq(0.1, 0.6, length.out = length(years))
est <- se <- numeric(length(years))
pooled_x <- pooled_y <- c()
for (i in seq_along(years)) {
  n <- 800
  income <- rnorm(n)
  age <- rnorm(n)
  vote <- rbinom(n, 1, plogis(-0.2 + true_slope[i] * income + 0.2 * age))
  co <- summary(glm(vote ~ income + age, family = binomial))$coefficients
  est[i] <- co["income", 1]
  se[i] <- co["income", 2]
  pooled_x <- c(pooled_x, income)
  pooled_y <- c(pooled_y, vote)
}
pooled <- coef(glm(pooled_y ~ pooled_x, family = binomial))[2]
covered <- abs(est - true_slope) < 1.96 * se

cat(sprintf("%-6s %8s %8s %8s\n", "Year", "truth", "estimate", "se"))
for (i in seq_along(years)) {
  cat(sprintf("%-6d %8.2f %8.2f %8.2f\n", years[i], true_slope[i], est[i],
    se[i]))
}
cat(sprintf("\nIntervals covering the truth: %d of %d\n", sum(covered),
  length(years)))
cat(sprintf("A single pooled slope: %.2f, which hides the trend\n", pooled))
cat(sprintf("Trend in the estimates (per decade): %.3f; truth %.3f\n",
  10 * coef(lm(est ~ years, weights = 1 / se^2))[2],
  10 * diff(range(true_slope)) / diff(range(years))))

plot(years, est, ylim = range(est - 2 * se, est + 2 * se), pch = 19,
  xlab = "Year", ylab = "Income slope (logit scale)",
  main = "The secret weapon: one regression per year")
segments(years, est - se, years, est + se)
lines(years, true_slope, lty = 2)

# Interpretation
cat("\nPlotting every year's estimate shows the trend and its noise at a",
  "glance; a single\npooled model reports one number and hides it. The next",
  "step is a multilevel model\nthat lets the slope vary smoothly over time.\n")
