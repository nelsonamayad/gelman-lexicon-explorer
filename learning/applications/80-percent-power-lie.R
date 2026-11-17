# Advanced application: The 80% Power Lie
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/80-percent-power-lie.R
#
# Research question: researchers plan new studies for "80% power" using
#   effect sizes from published studies. What power do those studies
#   actually have?
# Design: a simulated field. True effects vary across topics; the published
#   literature keeps only significant estimates; each new study is sized to
#   have 80% power for the published estimate of its topic.
# Estimand: the actual power of the planned studies at the true effects.
# Assumptions: true effects ~ N(0.15, 0.1^2) in standard units; pilot studies
#   have 50 participants per arm; a two-group comparison with known sd 1.
# Model: estimate ~ N(theta, 2 / n) for n per arm; significance at 5%.
# Evaluation: compare claimed (80%) and actual power across planned studies.

set.seed(80)
n_topics <- 20000
theta <- rnorm(n_topics, 0.15, 0.1)
n_pilot <- 50
se_pilot <- sqrt(2 / n_pilot)
pilot <- rnorm(n_topics, theta, se_pilot)
published <- abs(pilot / se_pilot) > qnorm(0.975)

# n per arm for 80% power at the published estimate
z <- qnorm(0.975) + qnorm(0.80)
d_pub <- abs(pilot[published])
n_plan <- ceiling(2 * (z / d_pub)^2)

# Actual power at the true effect, with the planned sample size
power_at <- function(d, n) {
  se <- sqrt(2 / n)
  1 - pnorm(qnorm(0.975) - d / se) + pnorm(-qnorm(0.975) - d / se)
}
actual <- power_at(theta[published], n_plan)

cat("Published share of pilot studies:",
  round(100 * mean(published)), "percent\n")
cat("Published estimate / true effect (median):",
  round(median(d_pub / abs(theta[published])), 2), "\n")
cat("Planned n per arm (median):", median(n_plan), "\n")
cat("Claimed power: 80 percent. Actual power (median):",
  round(100 * median(actual)), "percent;",
  "share of studies with actual power below 50%:",
  round(100 * mean(actual < 0.5)), "percent\n")

# Interpretation
cat("\nBecause published effects passed a significance filter, they are",
  "inflated, so studies\nplanned from them are too small. Plan instead",
  "from a deliberately conservative effect size,\nor from a meta-analytic",
  "estimate corrected for selection.\n")
