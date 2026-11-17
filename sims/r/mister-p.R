# Mister P: multilevel regression and poststratification for state opinion.
n_total <- 1200 # total sample size # <1>
old_share <- 0.75 # share of the sample that is old
gap_sd <- 0 # state-to-state spread in the age gap
resp_boost <- 1 # supporters' response rate / others' (same state, age)
set.seed(7) # <2>

S <- 50
age_gap <- 0.15 # young support 15 points higher than old, on average
base <- 0.45 + rnorm(S, 0, 0.08) # old-person support in each state
young_share <- runif(S, 0.3, 0.6) # census share young
size <- rlnorm(S, 0, 0.8) # relative population
gap <- age_gap + rnorm(S, 0, 1) * gap_sd # each state's age gap # <3>
p_old <- pmin(0.99, pmax(0.01, base))
p_young <- pmin(0.99, pmax(0.01, base + gap))
truth <- young_share * p_young + (1 - young_share) * p_old # <4>

# Respondents: state proportional to size, age skewed old. Within a
# state-age cell, supporters respond resp_boost times as often as others.
state <- integer(0)
young <- numeric(0)
y <- numeric(0)
while (length(y) < n_total) { # <5>
  s <- sample(S, n_total, replace = TRUE, prob = size)
  yg <- as.numeric(runif(n_total) > old_share)
  yy <- rbinom(n_total, 1, ifelse(yg == 1, p_young[s], p_old[s]))
  keep <- yy == 1 | runif(n_total) < 1 / resp_boost
  state <- c(state, s[keep])
  young <- c(young, yg[keep])
  y <- c(y, yy[keep])
}
state <- state[1:n_total]
young <- young[1:n_total]
y <- y[1:n_total]

# Step 1: common age effect, then partially pooled state intercepts
age_eff <- mean(y[young == 1]) - mean(y[young == 0]) # <6>
n <- tabulate(state, S)
raw <- tapply(y, factor(state, levels = 1:S), mean)
resid <- tapply(y - age_eff * young, factor(state, levels = 1:S), mean)
ok <- n > 0
mu <- sum(resid[ok] * n[ok]) / sum(n[ok])
v <- 0.25
tau2 <- max(0.0005, mean((resid[ok] - mu)^2) - mean(v / n[ok]))
w <- ifelse(ok, tau2 / (tau2 + v / n), 0)
old <- mu + w * (ifelse(ok, resid, mu) - mu) # <7>
# Step 2: poststratify with census age shares
mrp <- young_share * (old + age_eff) + (1 - young_share) * old # <8>

# National estimates against the population truth
pop_young <- sum(size * young_share) / sum(size)
national <- c(
  truth = sum(size * truth) / sum(size),
  unweighted = mean(y),
  weighted = pop_young * mean(y[young == 1]) +
    (1 - pop_young) * mean(y[young == 0]),
  mrp = sum(size * mrp) / sum(size)
) # <9>

rmse <- function(est) sqrt(mean((est - truth)^2, na.rm = TRUE))
cat("Error (RMSE, percentage points): raw state means ",
  round(100 * rmse(raw), 1), ", MRP ", round(100 * rmse(mrp), 1),
  "\nStates with no respondents: ", sum(!ok),
  "\nNational truth ", round(100 * national[["truth"]], 1),
  "%; errors in points: unweighted ",
  round(100 * (national[["unweighted"]] - national[["truth"]]), 1),
  ", weighted by age ",
  round(100 * (national[["weighted"]] - national[["truth"]]), 1),
  ", MRP ", round(100 * (national[["mrp"]] - national[["truth"]]), 1),
  "\n",
  sep = ""
)

plot(truth, raw, # <10>
  pch = 1, col = "grey50", cex = 0.5 + sqrt(n) / 4,
  xlim = c(0.2, 0.9), ylim = c(0, 1), xlab = "True state support",
  ylab = "Estimate"
)
points(truth, mrp, pch = 19, col = "#2166ac")
abline(0, 1, lty = 2)
legend("topleft", c("Raw state mean", "MRP"),
  pch = c(1, 19),
  col = c("grey50", "#2166ac"), bty = "n"
)

# Annotations
# 1. The page's controls: the sample size, the share of the sample that is old, how much the age gap varies by state, and how much more often supporters respond within a state-age cell (1 means opinion doesn't affect response).
# 2. Fixes the random numbers so the run is reproducible.
# 3. Each state's own age gap. With gap_sd above 0 the gap varies by state, which the simplified MRP below doesn't model (an omitted interaction).
# 4. Each state's true support: its young and old residents, weighted by the census share of each.
# 5. The survey over-samples the old, small states get few respondents, and with resp_boost above 1 opponents are dropped more often than supporters inside every cell.
# 6. Step 1a: a common age effect, estimated from everyone.
# 7. Step 1b: each state's intercept, partially pooled toward the national mean. States with few respondents are pulled hardest.
# 8. Step 2: poststratify, weighting each state's young and old predictions by its census shares.
# 9. The national truth and three estimates of it: the raw sample mean, the sample weighted to the population's age mix, and MRP averaged over the population.
# 10. Raw state means (open circles, sized by sample) and MRP estimates against the truth. The small circles scatter widely; the pooled estimates don't.
