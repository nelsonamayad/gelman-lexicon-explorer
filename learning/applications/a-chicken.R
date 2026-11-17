# Advanced application: A chicken
# A reproducible mini-study, base R only. Run with
#   Rscript learning/applications/a-chicken.R
#
# Research question: a fielding model rates second basemen by assists. Do its
#   inferences contain an implication we know is false, and does following
#   it back reveal the missing adjustment?
# Design: 60 simulated fielders on 30 teams; assists depend on skill and on
#   the team pitchers' ground-ball tendency.
# Estimand: each fielder's skill.
# Assumptions: skill doesn't depend on team; ground-ball tendency is
#   measured for each team.
# Model: (1) rate by raw assists; (2) rate by assists adjusted for team
#   ground balls (residuals from a regression on ground-ball tendency).
# Evaluation: the posterior-check-style test statistic is the correlation
#   between ratings and team ground-ball tendency, which should be near zero
#   if ratings measure skill; compare its distribution over 1,000 seasons
#   with the correlation of ratings and true skill.

set.seed(118)
season <- function(adjust) {
  gb <- rep(rnorm(30), each = 2)
  skill <- rnorm(60)
  assists <- 300 + 15 * skill + 32 * gb + rnorm(60, 0, 10)
  rating <- if (adjust) resid(lm(assists ~ gb)) else assists
  top10 <- order(rating, decreasing = TRUE)[1:10]
  c(cor_gb = cor(rating, gb), cor_skill = cor(rating, skill),
    top10_gb = sum(gb[top10] >= sort(gb, decreasing = TRUE)[20]))
}
raw <- t(replicate(1000, season(FALSE)))
adj <- t(replicate(1000, season(TRUE)))

show <- function(m, label) {
  cat(sprintf(paste0("%-24s rating vs ground balls %.2f, vs skill %.2f;",
    " top 10 on ground-ball teams %.1f\n"), label, mean(m[, "cor_gb"]),
    mean(m[, "cor_skill"]), mean(m[, "top10_gb"])))
}
show(raw, "Raw assists:")
show(adj, "Adjusted for ground balls:")
cat("(If ratings didn't depend on team, about 3.3 of the top 10 would play",
  "for the third of\nteams with the most ground balls.)\n")

# Interpretation
cat("\nThe raw model implies the best fielders cluster on ground-ball teams,",
  "which we know is\nfalse because skill doesn't depend on team. That absurd",
  "inference points to the omitted\nvariable; adjusting for it makes the",
  "ratings track skill. Compute many inferences from\na model, look for the",
  "ones you know are wrong, and trace them back.\n")
