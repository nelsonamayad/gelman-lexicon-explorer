# Advanced application: The Superplot
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/superplot.R
#
# Research question: within states, richer voters are more conservative;
#   across states, richer states vote less conservatively. How can one graph
#   show both, and which regression answers which question?
# Design: 10 simulated states differing in average income, size and baseline
#   conservatism, with a positive income slope inside every state.
# Estimands: (1) the within-state income slope; (2) the slope across state
#   averages; (3) the pooled slope that ignores states.
# Assumptions: a linear probability model is adequate for illustration; the
#   within-state slope is the same in every state.
# Model: least squares with state fixed effects (within), on state averages
#   weighted by size (between), and pooled.
# Evaluation: compare the three slopes and draw the superplot: within-state
#   lines, state averages sized by population, and the line through them.

set.seed(3)
S <- 10
size <- round(runif(S, 200, 2000))
avg_inc <- seq(-1, 1, length.out = S)
base <- 0.6 - 0.25 * avg_inc          # richer states are less conservative
d <- do.call(rbind, lapply(1:S, function(s) {
  inc <- rnorm(size[s], avg_inc[s], 0.6)
  p <- pmin(pmax(base[s] + 0.12 * (inc - avg_inc[s]), 0.02), 0.98)
  data.frame(state = s, inc = inc, y = rbinom(size[s], 1, p))
}))
within <- coef(lm(y ~ inc + factor(state), data = d))["inc"]
avg <- aggregate(cbind(inc, y) ~ state, data = d, FUN = mean)
between <- coef(lm(y ~ inc, data = avg, weights = size))["inc"]
pooled <- coef(lm(y ~ inc, data = d))["inc"]

cat(sprintf("Within-state slope (fixed effects): %+.3f\n", within))
cat(sprintf("Slope across state averages:        %+.3f\n", between))
cat(sprintf("Pooled slope ignoring states:       %+.3f\n", pooled))

plot(avg$inc, avg$y, cex = sqrt(size / 200), pch = 21, bg = "grey80",
  xlim = range(d$inc), ylim = c(0, 1), xlab = "Income",
  ylab = "Share conservative", main = "Superplot")
for (s in 1:S) {
  x <- avg_inc[s] + c(-1, 1)
  f <- coef(lm(y ~ inc, data = d[d$state == s, ]))
  lines(x, f[1] + f[2] * x, col = "steelblue")
}
abline(coef(lm(y ~ inc, data = avg, weights = size)), lty = 2)

# Interpretation
cat("\nThe within-state and between-state slopes have opposite signs, and the",
  "pooled slope\nmixes them. Each answers a different question; the",
  "superplot shows all three, with\nstate sizes, so readers don't mistake",
  "one for another.\n")
