# monarch-abm

A toy sandbox for playing with migration rules on an interactive globe. It is not a fully fledged
model: the populations, habitat maps and parameter values are hypothetical.

## Run it

Download [`migration-sketch.html`](explorer-sketch/standalone/migration-sketch.html) and open it in
a web browser. It is a single file, works offline, and needs nothing installed.

From a clone of this repository, you can also open `explorer-sketch/index.html`.

It opens on monarchs; the switch at the top changes to waterfowl. Drag the globe to spin it, scroll
to zoom. Sliders change the rules mid-season, and presets restart the season.

## Change it

Everything is in `explorer-sketch/`:

| File | What it does |
|---|---|
| `sim.js` | The model, parameter ranges and species settings |
| `index.html`, `app.js` | The globe and controls |
| `build_data.R` | Makes the map layers (`grid.js`, `earth.js`) |
| `build_standalone.js` | Packs everything into the single file |
| `test_sim.js` | Runs a season for each species and checks the results |

Run these from inside `explorer-sketch/`:

```bash
node test_sim.js                    # one species or setting: node test_sim.js monarch goal=1
node build_standalone.js            # remake the single file after changing anything
Rscript --vanilla build_data.R .    # remake the maps; needs terra, sf, maps, png, jsonlite
```

To add a species, add its map layers in `build_data.R` and its settings to `SPECIES` in `sim.js`.

`notes/` has a guide and CSV template for collecting species parameters from the literature.

Bundled libraries: three.js (MIT) and Hanken Grotesk (SIL Open Font License); licences are in
`explorer-sketch/lib/`.
