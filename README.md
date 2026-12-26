# Migration Modeling

Simulation models of animal migration: how migrants navigate, and how landscape shapes where
they end up. This repository was formerly **Migration-ABM**; old links redirect here.

## What's here

| Folder | What it is | Status |
|---|---|---|
| [`papers/Ecological Modelling Paper/`](papers/Ecological%20Modelling%20Paper/) | *Inferring the relative importance of navigation and landscape effects for migratory populations using agent-based models.* Ecological Modelling, 2024. [doi:10.1016/j.ecolmodel.2024.111008](https://doi.org/10.1016/j.ecolmodel.2024.111008). Western monarchs; true vs. vector navigation. | Frozen: code as published |
| [`papers/Eastern-Monarch-Migration/`](https://github.com/mkendzel/Eastern-Monarch-Migration) | Eastern monarchs: multi-vector navigation, local vs. global landscape effects. Kept in its own repository and linked here. | Frozen: code as published |

In development, not yet public: a population-flow model with individual agents sampled from the
same rules, and an interactive globe for exploring it. It will be added here as its own folder.

## Citing

Cite the paper behind the model you use. For the Ecological Modelling paper's code exactly as
published, use [release v1.1](https://github.com/mkendzel/Migration-Modeling/releases/tag/v1.1).
Releases v1.0 and v1.1 predate this layout: the paper folder was then at the top level, so if an
old link to a file doesn't work, look under `papers/` or browse release v1.1.

## Rules

- Paper folders are frozen: they hold the code exactly as published. New work goes in its own
  model folder, never into a paper folder.
- Large raw data files are not in git (GitHub's 100 MB file limit).
