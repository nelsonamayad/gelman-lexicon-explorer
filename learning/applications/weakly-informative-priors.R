# Advanced application: Weakly Informative Priors
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/weakly-informative-priors.R
#
# Research question: in small logistic regressions, how often does maximum
#   likelihood give absurd coefficients, and does a weakly informative prior
#   fix that without distorting ordinary cases?
# Design: 1,000 simulated datasets of 30 observations with one binary and one
#   continuous predictor; the true coefficients are moderate (1.5 and 0.5).
# Estimand: the coefficient of the binary predictor (true value 1.5).
# Assumptions: predictors are standardized as in Gelman et al. (2008); the
#   prior is Cauchy(0, 2.5) on coefficients and Cauchy(0, 10) on the
#   intercept, applied through the posterior mode.
# Model: (1) glm maximum likelihood; (2) the posterior mode under the weakly
#   informative prior, found with optim.
# Evaluation: share of datasets with a huge estimate (|b| > 10, a sign of
#   separation), and the median absolute error of each method.

set.seed(7)
reps <- 1000
n <- 30
b_true <- c(-0.5, 1.5, 0.5)

post_mode <- function(X, y) {
  scale <- c(10, rep(2.5, ncol(X) - 1))
  nlp <- function(b) {
    eta <- X %*% b
    -sum(y * eta - log1p(exp(eta))) + sum(log1p((b / scale)^2))
  }
  optim(rep(0, ncol(X)), nlp, method = "BFGS")$par
}
res <- t(replicate(reps, {
  x1 <- rbinom(n, 1, 0.3)
  x2 <- rnorm(n)
  y <- rbinom(n, 1, plogis(b_true[1] + b_true[2] * x1 + b_true[3] * x2))
  # Gelman et al. scaling: binary centered, continuous to sd 0.5
  X <- cbind(1, x1 - mean(x1), (x2 - mean(x2)) / (2 * sd(x2)))
  ml <- suppressWarnings(glm.fit(X, y, family = binomial())$coefficients[2])
  c(ml = ml, wip = post_mode(X, y)[2])
}))
colnames(res) <- c("ml", "wip")

cat(sprintf("Datasets with |estimate| > 10: ML %.1f%%, prior %.1f%%\n",
  100 * mean(abs(res[, "ml"]) > 10), 100 * mean(abs(res[, "wip"]) > 10)))
cat(sprintf("Median absolute error: ML %.2f, prior %.2f\n",
  median(abs(res[, "ml"] - b_true[2])),
  median(abs(res[, "wip"] - b_true[2]))))
ok <- abs(res[, "ml"]) < 10
cat(sprintf("Among datasets without separation, mean estimate: ML %.2f,",
  mean(res[ok, "ml"])), sprintf("prior %.2f (truth 1.5)\n",
  mean(res[ok, "wip"])))

# Interpretation
cat("\nWith small samples, separation sends maximum-likelihood estimates",
  "off to infinity in a\nnoticeable share of datasets. The weakly",
  "informative prior keeps every estimate finite\nand lowers the typical",
  "error. With only 30 observations it also pulls estimates toward\nzero",
  "(compare the means without separation); with more data that pull fades.",
  "Check\nthe prior's implications with a prior predictive simulation for",
  "your own problem.\n")
