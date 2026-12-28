# Species parameters for the migration flow model: research brief

**Task.** For each assigned bird species, find published values for the parameters below,
for **autumn (post-breeding) migration** of **one named population or flyway**. Record every
value in `species-parameters-template.csv`, one row per value per source.

The model moves a population across a 20 km equal-area grid. Each step, birds pick a neighbour
cell by a von Mises heading (mean direction + concentration) weighted by habitat quality,
linger at good stopover habitat, depart on a date distribution, and settle for winter in
suitable habitat south of a winter limit. The parameters below feed those rules, plus the maps
and numbers used to start and check a run.

## Rules

1. **Cite every value**: full citation plus DOI or URL, study region, study years, sample size (n), method.
2. **Report statistics as published.** Do not convert units or statistics (e.g. leave a circular SD
   as a circular SD); note exactly what was reported. Conversions are done downstream.
3. **Evidence quality, best first:** individual tracking (GPS, geolocators, Motus) > weather radar >
   band/ring recoveries > orientation-cage experiments > range maps and expert accounts.
   Several sources for one parameter are welcome: one row each.
4. **Split by age and sex when the source does.** Juveniles and adults often differ in timing and
   navigation. Use the `age_class` column: `juvenile`, `adult`, `all`, or `unknown`.
5. **Name the population.** Values from different flyways are not interchangeable.
6. **Never estimate or fill gaps.** If nothing is found, add one row with `value` = `not found` and
   list where you looked in `notes`.
7. **Confidence** (`high` / `medium` / `low`): high = direct measurement, n ≥ 20, this population;
   medium = smaller n, nearby population, or indirect method; low = expert account, range map,
   or a single individual.

## Parameters

`id` is what goes in the `parameter_id` column. *Fitted* means the model will estimate it from data;
literature values serve as starting points and plausibility checks.

### A. Population inputs (maps and counts used to start and scale a run)

| id | What to find | Unit / format |
|---|---|---|
| `breeding_distribution_source` | Best breeding-season abundance or range map (e.g. eBird Status & Trends product and version, Breeding Bird Survey, national atlas) | name + URL |
| `nonbreeding_distribution_source` | Best winter abundance or range map | name + URL |
| `population_size` | Population estimate for this population or flyway | individuals; give year |
| `body_mass` | Mean body mass in autumn (for biomass) | g; mean ± SD |
| `wintering_area` | Main wintering concentrations: one row each | name; lat, lon in `notes`; share of population if known |
| `stopover_area` | Major known stopover or staging regions: one row each | name; lat, lon in `notes` |

### B. Navigation

| id | What to find | Unit / format | Model use |
|---|---|---|---|
| `heading_mean` | Mean autumn migratory direction | degrees clockwise from true north; state method and location | compass heading |
| `heading_concentration` | Spread of headings: report whichever is given (mean resultant length *r*, circular SD, angular deviation, or κ) | as published; name the statistic in `notes`; say whether individual-level (cage, single tracks) or population-level (recoveries, radar) | κ (converted downstream) |
| `navigation_evidence` | Displacement experiments, juvenile vs adult differences, evidence of correcting toward a goal vs holding a fixed course | short text summary per study | compass-to-goal blend (fitted) |
| `wind_response` | Drift vs compensation for crosswinds; tailwind selection; usual flight altitude | text + any reported drift or compensation index | wind drift |

### C. Movement

| id | What to find | Unit / format | Model use |
|---|---|---|---|
| `migration_distance` | Breeding-to-wintering distance | km | check |
| `migration_speed_overall` | Total distance ÷ total migration duration, stopovers included | km/day | check |
| `travel_speed_flight_days` | Distance per day or night on days with flight, or flight bout length | km/day or km/flight | distance per day |
| `stopover_count` | Number of stopovers per autumn migration | count | lingering (fitted) |
| `stopover_duration` | Mean length of a stopover, and total days stopped | days | lingering (fitted) |
| `flight_timing` | Nocturnal, diurnal, or both | category | radar check |
| `flight_mode` | Flapping, soaring, or mixed. Soaring migrants follow thermals and may need a different movement rule: flag it | category | model fit |

### D. Habitat and barriers

| id | What to find | Unit / format | Model use |
|---|---|---|---|
| `stopover_habitat` | Habitat or land-cover types used at stopovers, ranked; selection ratios if published | text + any ratios | habitat layer + attraction (fitted) |
| `wintering_habitat` | Habitat or land-cover types used in winter | text | settling layer |
| `open_water_crossing` | Does the population cross open sea or large lakes (e.g. Gulf of Mexico)? Maximum non-stop over-water distance | yes / no / partial + km | avoid open ocean |
| `other_barriers` | Avoidance or detours around mountains, deserts, etc. | text | habitat layer |

### E. Timing and winter limits

| id | What to find | Unit / format | Model use |
|---|---|---|---|
| `departure_date` | Departure from breeding grounds: median and spread | date; SD in days or 10–90% range | departure peak + spread |
| `arrival_date_winter` | Arrival on wintering grounds: median and range | date | check |
| `departure_triggers` | Weather, temperature, freeze-up, or photoperiod cues | text | freeze-line rule |
| `winter_northern_limit` | Northern edge of regular wintering, and what sets it (ice-free water, isotherm, snow cover) | latitude °N + text | winter freeze line |
| `hard_weather_movements` | Do wintering birds move again in cold snaps? | yes / no + text | future rule |

### F. Survival

| id | What to find | Unit / format |
|---|---|---|
| `survival_migration` | Survival or mortality during autumn migration | per day or per season; state which |
| `survival_annual` | Annual survival, by age class | proportion |
| `mortality_sea_crossing` | Losses specifically during water or barrier crossings | proportion; method |

### G. Data available for testing the model

| id | What to find | Format |
|---|---|---|
| `tracking_dataset` | Public or published tracking studies: Movebank study ID or data DOI, device type, n individuals, years | one row each |
| `band_recoveries` | Band or ring recovery datasets (e.g. USGS Bird Banding Lab): approximate count and years | text |
| `motus_detections` | Motus tagging projects for this species | project IDs |
| `ebird_status_trends` | Is there an eBird Status & Trends weekly abundance product? | yes / no + URL |
| `radar_studies` | Weather-radar studies that isolate this species or group | citation |

## Output format

`species-parameters-template.csv` columns, in order:

| Column | Content |
|---|---|
| `species` | Common name |
| `scientific_name` | Binomial |
| `population` | Population or flyway name, e.g. "Mississippi Flyway" |
| `age_class` | juvenile / adult / all / unknown |
| `parameter_id` | An id from the tables above |
| `value` | The value as published, or `not found` |
| `unit` | Unit or statistic name, e.g. "deg", "km/day", "circular SD (rad)" |
| `uncertainty` | SD, CI, or range as published |
| `n` | Sample size |
| `method` | e.g. "GPS tracking", "orientation cage", "band recoveries" |
| `citation` | Short citation, e.g. "Author et al. 2019, J. Avian Biol." |
| `doi_or_url` | DOI or URL |
| `study_region` | Where the data came from |
| `study_years` | e.g. 2014–2017 |
| `confidence` | high / medium / low (rule 7) |
| `notes` | Anything needed to interpret the value; lat/lon for areas |

Format example only (not real data):

```
species,scientific_name,population,age_class,parameter_id,value,unit,uncertainty,n,method,citation,doi_or_url,study_region,study_years,confidence,notes
Example species,Exemplum exemplum,Central Flyway,adult,heading_mean,190,deg,circular SD 0.6 rad,42,GPS tracking,Author et al. 2020 J. Example,https://doi.org/10.0000/example,Saskatchewan,2016-2018,high,mean of individual mean headings
```

## Note on heading concentration

Report the statistic exactly as published. The model needs the von Mises κ, which is
computed downstream from the mean resultant length *r* (κ = A₁⁻¹(r), where for a wrapped-normal
SD σ in radians, r = exp(−σ²/2)). The quick formula κ ≈ 1/σ² only holds
for tight distributions.
