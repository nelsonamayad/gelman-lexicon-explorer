# Mister P: multilevel regression and poststratification for state opinion.
import numpy as np
import matplotlib.pyplot as plt

n_total = 1200   # total sample size
old_share = 0.75  # share of the sample that is old
gap_sd = 0       # state-to-state spread in the age gap
resp_boost = 1   # supporters' response rate / others' (same state, age)
rng = np.random.default_rng(7)

S, age_gap = 50, 0.15                  # young support 15 points higher
base = 0.45 + rng.normal(0, 0.08, S)   # old-person support in each state
young_share = rng.uniform(0.3, 0.6, S)  # census share young
size = rng.lognormal(0, 0.8, S)         # relative population
gap = age_gap + rng.normal(0, 1, S) * gap_sd  # each state's age gap
p_old = np.clip(base, 0.01, 0.99)
p_young = np.clip(base + gap, 0.01, 0.99)
truth = young_share * p_young + (1 - young_share) * p_old

# Respondents: state proportional to size, age skewed old. Within a
# state-age cell, supporters respond resp_boost times as often as others.
state, young, y = [], [], []
while sum(len(b) for b in y) < n_total:
    s = rng.choice(S, n_total, p=size / size.sum())
    yg = (rng.uniform(size=n_total) > old_share).astype(float)
    yy = rng.binomial(1, np.where(yg == 1, p_young[s], p_old[s]))
    keep = (yy == 1) | (rng.uniform(size=n_total) < 1 / resp_boost)
    state.append(s[keep])
    young.append(yg[keep])
    y.append(yy[keep])
state = np.concatenate(state)[:n_total]
young = np.concatenate(young)[:n_total]
y = np.concatenate(y)[:n_total]

# Step 1: common age effect, then partially pooled state intercepts
age_eff = y[young == 1].mean() - y[young == 0].mean()
n = np.bincount(state, minlength=S)
ok = n > 0
safe_n = np.maximum(n, 1)
raw = np.where(ok, np.bincount(state, y, S) / safe_n, np.nan)
resid = np.where(ok, np.bincount(state, y - age_eff * young, S) / safe_n,
                 np.nan)
mu = np.sum(resid[ok] * n[ok]) / n[ok].sum()
v = 0.25
tau2 = max(0.0005, np.mean((resid[ok] - mu) ** 2) - np.mean(v / n[ok]))
w = np.where(ok, tau2 / (tau2 + v / safe_n), 0)
old = mu + w * (np.where(ok, resid, mu) - mu)
# Step 2: poststratify with census age shares
mrp = young_share * (old + age_eff) + (1 - young_share) * old

# National estimates against the population truth
pop_young = np.sum(size * young_share) / size.sum()
nat_truth = np.sum(size * truth) / size.sum()
nat = {
    "unweighted": y.mean(),
    "weighted by age": pop_young * y[young == 1].mean()
    + (1 - pop_young) * y[young == 0].mean(),
    "MRP": np.sum(size * mrp) / size.sum(),
}


def rmse(est):
    return np.sqrt(np.nanmean((est - truth) ** 2))


print(f"Error (RMSE, percentage points): raw state means "
      f"{100 * rmse(raw):.1f}, MRP {100 * rmse(mrp):.1f}")
print(f"States with no respondents: {np.sum(~ok)}")
print(f"National truth {100 * nat_truth:.1f}%; errors in points: "
      + ", ".join(f"{k} {100 * (v - nat_truth):.1f}" for k, v in nat.items()))

plt.scatter(truth, raw, s=10 + 3 * n, facecolors="none", edgecolors="0.5",
            label="Raw state mean")
plt.scatter(truth, mrp, color="#2166ac", label="MRP")
plt.plot([0, 1], [0, 1], "k--")
plt.xlim(0.2, 0.9)
plt.ylim(0, 1)
plt.xlabel("True state support")
plt.ylabel("Estimate")
plt.legend()
plt.show()
