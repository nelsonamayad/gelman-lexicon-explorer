# The worst visual display of all time: the Stroop test in black and white.
bw <- FALSE # print in black and white? # <1>
no_color <- 0 # share of readers who can't tell the inks apart # <2>
set.seed(109) # <3>

# Reaction times (ms). Ink that conflicts with the word slows reading,
# but only if the reader can see the colors.
trial <- function(incongruent) {
  base <- rlnorm(400, log(600), 0.15)
  sees <- runif(400) >= no_color
  base + if (incongruent && !bw) sees * rnorm(400, 120, 40) else 0 # <4>
}
congruent <- trial(FALSE)
incongruent <- trial(TRUE)
cat("Interference effect (incongruent minus congruent): ",
  round(mean(incongruent) - mean(congruent)), " ms\n",
  sep = ""
)

boxplot(list(Congruent = congruent, Incongruent = incongruent), # <5>
  col = c("grey70", if (bw) "grey70" else "#d6604d"),
  ylab = "Reaction time (ms)"
)

# Annotations
# 1. The page's control: whether the test is printed in black and white.
# 2. The share of readers who can't tell the ink colors apart, such as some color-blind readers.
# 3. Fixes the random numbers so the run is reproducible.
# 4. The Stroop interference: conflicting ink slows the reader, but only if the reader can see the colors.
# 5. Reaction times for congruent and incongruent words. In black and white the effect vanishes, and the display can't do its one job.
