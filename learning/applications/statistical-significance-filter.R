# Advanced application: The Statistical Significance Filter
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/statistical-significance-filter.R
#
# Research question: a field studies effects of about 0.1 standard units with
#   studies whose standard error is 0.25. If only significant results are
#   published, how far do published estimates overstate the truth, and how
#   often do they get the sign wrong?
# Design: simulate many replications of one study design (no real data).
# Estimand: the true effect theta; the quantities of interest are power,
#   the Type S error rate and the Type M (exaggeration) ratio among
#   significant results.
# Assumptions: the estimate is normal around theta with known standard error;
#   significance means |estimate / se| > 1.96; studies are independent.
# Model: estimate ~ N(theta, se^2); exact calculations follow Gelman and
#   Carlin (2014), "Beyond power calculations".
# Evaluation: compare simulated power, Type S and Type M with the exact values.

set.seed(2014)
theta <- 0.1
se <- 0.25
n_sims <- 200000

# Exact design calculations (Gelman and Carlin's retrodesign)
retrodesign <- function(theta, se, alpha = 0.05) {
  z <- qnorm(1 - alpha / 2)
  p_hi <- 1 - pnorm(z - theta / se)
  p_lo <- pnorm(-z - theta / se)
  power <- p_hi + p_lo
  type_s <- p_lo / power
  # E|estimate| given significance, by numerical integration
  f <- function(y) abs(y) * dnorm(y, theta, se)
  e_abs <- (integrate(f, z * se, Inf)$value +
    integrate(f, -Inf, -z * se)$value) / power
  list(power = power, type_s = type_s, type_m = e_abs / theta)
}
exact <- retrodesign(theta, se)

# Simulation of the same design
est <- rnorm(n_sims, theta, se)
sig <- abs(est / se) > qnorm(0.975)
sim <- list(
  power = mean(sig),
  type_s = mean(est[sig] < 0),
  type_m = mean(abs(est[sig])) / theta
)

cat("Design: theta =", theta, " se =", se, "\n\n")
cat(sprintf("%-28s %10s %10s\n", "", "exact", "simulated"))
cat(sprintf("%-28s %10.3f %10.3f\n", "Power", exact$power, sim$power))
cat(sprintf("%-28s %10.3f %10.3f\n", "Type S (wrong sign)",
  exact$type_s, sim$type_s))
cat(sprintf("%-28s %10.2f %10.2f\n", "Type M (exaggeration)",
  exact$type_m, sim$type_m))

# Interpretation
cat("\nWith power of about", round(100 * exact$power), "percent,",
  "a published (significant) estimate overstates the effect about",
  round(exact$type_m, 1), "times,\nand about",
  round(100 * exact$type_s), "percent of significant results have the",
  "wrong sign. Design calculations\nlike these belong in the planning of",
  "a study, using a plausible effect size from outside the study.\n")
