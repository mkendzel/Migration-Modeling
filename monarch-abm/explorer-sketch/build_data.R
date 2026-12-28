# Build the map layers for the migration sketch.
#   grid.js   : simulation grid (Lambert azimuthal equal-area, 20 km cells), one byte per cell per layer
#                 type    0 = ocean, 1 = land, 2 = lake
#                 wet     waterfowl habitat and wintering quality (wetlands)
#                 wbreed  waterfowl breeding range
#                 mhab    monarch travel and nectar habitat
#                 mroost  monarch overwintering sites
#                 mbreed  monarch breeding range
#   earth.png, earth.js : base texture for the globe (earth.js is what the page loads)
#
# Coastlines and lakes come from the R 'maps' package. The species layers are HYPOTHETICAL:
# smooth blobs placed by hand on well-known regions. Replace them with real layers here.
#
# Usage: Rscript --vanilla build_data.R <output_dir>     (needs terra, sf, maps, png, jsonlite)

suppressPackageStartupMessages({ library(terra); library(sf); library(maps); library(png) })
sf_use_s2(FALSE)
out <- commandArgs(TRUE)[1]; if (is.na(out)) out <- "."

# ---- grid definition (must match GRID in sim.js) ---------------------------
R <- 6371.0088; lat0 <- 40; lon0 <- -98; cell <- 20
x0 <- -4200; x1 <- 4200; y0 <- -3600; y1 <- 4000
nx <- (x1 - x0) / cell; ny <- (y1 - y0) / cell; N <- nx * ny
d2r <- pi / 180; s0 <- sin(lat0 * d2r); c0 <- cos(lat0 * d2r)

laea_inv <- function(x, y) {
  rho <- sqrt(x^2 + y^2); cc <- 2 * asin(pmin(1, rho / (2 * R)))
  phi <- asin(cos(cc) * s0 + y * sin(cc) * c0 / rho)
  lam <- lon0 * d2r + atan2(x * sin(cc), rho * c0 * cos(cc) - y * s0 * sin(cc))
  cbind(lon = lam / d2r, lat = phi / d2r)
}
laea_fwd <- function(lon, lat) {
  p <- lat * d2r; dl <- (lon - lon0) * d2r
  k <- sqrt(2 / (1 + s0 * sin(p) + c0 * cos(p) * cos(dl)))
  cbind(x = R * k * cos(p) * sin(dl), y = R * k * (c0 * sin(p) - s0 * cos(p) * cos(dl)))
}

col_i <- rep(seq_len(nx), times = ny); row_i <- rep(seq_len(ny), each = nx)  # row-major, row 1 = north
X <- x0 + (col_i - 0.5) * cell; Y <- y1 - (row_i - 0.5) * cell
ll <- laea_inv(X, Y)

# ---- land / lake masks via a fine lon-lat raster ----------------------------
world <- st_make_valid(st_as_sf(maps::map("world", fill = TRUE, plot = FALSE)))
lakes <- st_make_valid(st_as_sf(maps::map("lakes", fill = TRUE, plot = FALSE)))
fine <- rast(ext(-180, -20, -15, 86), resolution = 0.05, crs = "EPSG:4326")
land_f <- rasterize(vect(world), fine, field = 1, background = 0)
lake_f <- rasterize(vect(lakes), fine, field = 1, background = 0)
pick <- function(r) { v <- terra::extract(r, ll)[, 1]; v[is.na(v)] <- 0; v }
type <- ifelse(pick(lake_f) > 0, 2L, ifelse(pick(land_f) > 0, 1L, 0L))

# ---- helpers for the hypothetical species layers -----------------------------
lon <- ll[, 1]; lat <- ll[, 2]
smooth <- function(t) { t <- pmin(1, pmax(0, t)); t * t * (3 - 2 * t) }
# sum of Gaussian blobs: amp at each centre, fading over sd_km
blob_layer <- function(b) {
  xy <- laea_fwd(b$lon, b$lat); s <- numeric(N)
  for (i in seq_len(nrow(b))) s <- s + b$amp[i] * exp(-((X - xy[i, 1])^2 + (Y - xy[i, 2])^2) / (2 * b$sd_km[i]^2))
  s
}

# ---- waterfowl: wetlands ------------------------------------------------------
m <- matrix(as.numeric(type != 1), ny, nx, byrow = TRUE)           # water = 1
wr <- rast(m); near_water <- as.vector(t(as.matrix(focal(wr, w = 5, fun = mean, na.rm = TRUE), wide = TRUE)))
coast <- ifelse(type == 1, near_water, 0)

blobs <- read.csv(text = "
lon,lat,sd_km,amp,name
-113,52.5,260,0.85,Prairie potholes NW
-106,51,260,0.95,Prairie potholes
-100,48.5,240,0.95,Prairie potholes
-97,46,200,0.85,Prairie potholes SE
-111.5,58.7,200,0.70,Peace-Athabasca delta
-135,68,220,0.60,Mackenzie delta
-147,66.5,220,0.60,Yukon flats
-163,61.5,220,0.65,Yukon-Kuskokwim delta
-85,54,280,0.45,Hudson Bay lowlands
-83,42.5,140,0.40,Great Lakes marshes
-98,40.6,110,0.50,Rainwater basin
-101.5,34,200,0.45,Playa lakes
-112.4,41.2,100,0.60,Great Salt Lake
-121.6,42,100,0.60,Klamath basin
-121.6,38.8,150,0.90,Central Valley
-91,33.5,240,0.90,Mississippi alluvial valley
-91.5,29.8,200,0.95,Louisiana coast
-95.5,28.8,180,0.85,Texas coast
-97.6,24.5,160,0.70,Tamaulipas lagoons
-107.5,24.5,160,0.60,Sinaloa coast
-76.3,38.3,120,0.75,Chesapeake Bay
-76.2,35.4,120,0.60,Pamlico Sound
-80.8,26,150,0.55,Everglades
")
wet <- pmin(1, 0.08 + 0.45 * coast + blob_layer(blobs))
wet[type == 2] <- pmax(wet[type == 2], 0.6)
wet[type == 0] <- 0
# breeding: wetlands of the prairie-parkland-boreal belt and Alaska
wbreed <- wet^1.5 * smooth((lat - 44) / 5) * (1 - smooth((lat - 69) / 4)) * ifelse(lon < -86, 1, pmax(0, 1 - (lon + 86) / 6))

# ---- monarchs -----------------------------------------------------------------
hab <- read.csv(text = "
lon,lat,sd_km,amp,name
-97.5,31,260,0.85,Texas funnel
-97.5,36.5,300,0.60,Southern Plains
-92,41,420,0.50,Midwest
-81,42,300,0.35,Great Lakes
-84,34,280,0.30,Southeast
-76.5,38.5,180,0.40,Atlantic coast
-100.5,25.5,230,0.80,Sierra Madre Oriental
-100.3,21,200,0.75,Central Mexican highlands
-120.5,36,220,0.60,California coast ranges
-113.5,47,190,-0.35,Northern Rockies
-109,43,190,-0.35,Central Rockies
-106.5,38.5,180,-0.40,Southern Rockies
-107,34,160,-0.25,New Mexico highlands
-107,28,190,-0.25,Sierra Madre Occidental
")
roost <- read.csv(text = "
lon,lat,sd_km,amp,name
-100.25,19.6,50,1.00,Oyamel fir forests (Michoacan)
-99.8,19.25,40,0.60,Nevado de Toluca
-122.7,37.9,35,0.40,Marin coast
-122.0,37.0,35,0.65,Santa Cruz
-121.9,36.6,35,0.70,Monterey
-120.65,35.15,40,0.95,Pismo Beach
-119.8,34.45,40,0.75,Santa Barbara
-118.6,34.05,40,0.40,Los Angeles coast
")
breed <- read.csv(text = "
lon,lat,sd_km,amp,name
-91,42.5,450,1.00,Corn Belt
-82,43.5,340,0.70,Great Lakes and Ontario
-75,42.5,300,0.45,Northeast
-98.5,41,350,0.50,Central Plains
-117.5,42,350,0.12,Western interior
-120.5,39,250,0.08,California
")
mroost <- pmin(1, blob_layer(roost)); mroost[type != 1] <- 0
mhab <- pmin(1, pmax(0, 0.25 + blob_layer(hab))) * (1 - 0.8 * smooth((lat - 49) / 6))   # little nectar in the boreal forest
mhab <- mhab * smooth((lat - 11) / 5)                                              # and none modelled south of Mexico
mhab <- pmax(mhab, mroost); mhab[type == 2] <- 0.1; mhab[type == 0] <- 0
mbreed <- blob_layer(breed) * smooth((lat - 30) / 5) * (1 - smooth((lat - 49) / 4))
wbreed[type == 0] <- 0; mbreed[type != 1] <- 0

# one base64 string per grid row = that row's bytes for each layer in turn
b64 <- function(raw) gsub("[\r\n]", "", jsonlite::base64_enc(raw))
byte <- function(v) as.raw(round(pmin(1, pmax(0, v)) * 255))
layers <- list(type = as.raw(type), wet = byte(wet), wbreed = byte(wbreed / max(wbreed)),
               mhab = byte(mhab), mroost = byte(mroost), mbreed = byte(mbreed / max(mbreed)))
rows <- vapply(seq_len(ny), function(r) {
  k <- ((r - 1) * nx + 1):(r * nx)
  b64(do.call(c, lapply(unname(layers), function(v) v[k])))
}, "")
writeLines(c("// generated by build_data.R: simulation grid; each string is one grid row, holding its bytes for every layer in turn",
             sprintf("window.FLYWAY_GRID = { layers: [%s], rows: [", paste0('"', names(layers), '"', collapse = ", ")),
             paste0('"', rows, '"', c(rep(",", ny - 1), "")), "] };"),
           file.path(out, "grid.js"))
cat(sprintf("grid %d x %d = %d cells | land %.1f%% lake %.1f%% ocean %.1f%%\n", nx, ny, N,
            100 * mean(type == 1), 100 * mean(type == 2), 100 * mean(type == 0)))

# ---- globe texture (equirectangular, 4096 x 2048) ----------------------------
W <- 4096; H <- 2048
g <- rast(ext(-180, 180, -90, 90), ncols = W, nrows = H, crs = "EPSG:4326")
world$code <- ifelse(world$ID %in% c("Greenland", "Antarctica"), 3, 1)
landg <- rasterize(vect(world), g, field = "code", background = 0)
lakeg <- rasterize(vect(lakes), g, field = 1, background = 0)
bord <- rasterize(as.lines(vect(world)), g, field = 1, background = 0, touches = TRUE)
shelf <- focal(landg > 0, w = 15, fun = mean, na.rm = TRUE)
mat <- function(r) { v <- as.matrix(r, wide = TRUE); v[is.na(v)] <- 0; v }
L <- mat(landg); K <- mat(lakeg); B <- mat(bord); S <- mat(shelf)
lon_g <- matrix(xFromCol(g, 1:W), H, W, byrow = TRUE); lat_g <- matrix(yFromRow(g, 1:H), H, W)

hex <- function(h) col2rgb(h)[, 1] / 255
mix <- function(a, b, t) list(r = a[1] + (b[1] - a[1]) * t, g = a[2] + (b[2] - a[2]) * t, b = a[3] + (b[3] - a[3]) * t)
ocean <- mix(hex("#0d2f4f"), hex("#1b5d86"), pmin(1, S * 1.6)^1.5)
base_land <- mix(hex("#3e4c3b"), hex("#7f8a82"), pmin(1, pmax(0, (abs(lat_g) - 50) / 22)))
land <- base_land   # habitat is drawn over this by the page, per species
ice <- hex("#dbe6ec"); lakec <- hex("#22719a"); borderc <- hex("#8fa197")
img <- array(0, c(H, W, 3))
for (i in 1:3) {
  ch <- ocean[[i]]
  ch[L == 1] <- land[[i]][L == 1]
  ch[L == 3] <- ice[i]
  ch[K == 1] <- lakec[i]
  ch[B == 1 & L > 0] <- ch[B == 1 & L > 0] * 0.6 + borderc[i] * 0.4
  grat <- (abs(lon_g / 15 - round(lon_g / 15)) < 0.006) | (abs(lat_g / 15 - round(lat_g / 15)) < 0.012)
  ch[grat] <- pmin(1, ch[grat] + 0.05)
  img[, , i] <- pmin(1, pmax(0, ch))
}
writePNG(img, file.path(out, "earth.png"))
cat("earth.png", round(file.size(file.path(out, "earth.png")) / 1e6, 2), "MB\n")
pf <- file.path(out, "earth.png")
writeLines(c("// generated by build_data.R: globe texture (earth.png) as a data URI",
             paste0("window.FLYWAY_EARTH = 'data:image/png;base64,", b64(readBin(pf, "raw", file.size(pf))), "';")),
           file.path(out, "earth.js"))
