# AGENTS.md — Codebase Context & Maintenance Guide

> **Purpose:** Single-source reference for AI agents working on `steam-dev-helper-ml`. Read this file first instead of scanning the entire repository. Only open individual source files when you need to edit them or inspect implementation details not covered here.

---

## Sync Metadata

- **Last Synced Commit:** `1bdfa198885bdfcebd671a5310a9203c30bcb2b1` *(+ uncommitted working tree changes at time of creation — update this hash immediately after the next commit)*
- **Last Synced Date:** `2026-12-11`
- **Branch:** `main`

---

## Maintenance Protocol (Git-Log Driven Updates)

Any AI agent working in this repository **MUST** keep `AGENTS.md` in sync with the codebase using `git log` rather than re-reading every file.

### When to Update This Document
1. **Start of session (drift check):** Compare `Last Synced Commit` above against `git rev-parse HEAD`. If `HEAD` is newer (or `git status -s` shows untracked/modified structural files), sync `AGENTS.md` before doing major work.
2. **End of significant changes:** Whenever a task adds/moves/deletes files, changes API schemas/endpoints, modifies frontend pages or `localStorage`/API integration, updates ML models, or alters build/deploy configs.
3. **Periodically:** At least once every ~5 commits or before handing off work.

### How to Sync Using Git Logs (Do NOT Read the Whole Repo)
Run these commands to inspect only what changed since `Last Synced Commit`:

```bash
# 1. Check current HEAD vs Last Synced Commit
git rev-parse HEAD

# 2. Review commit history and touched files since the last sync
git log <LAST_SYNCED_COMMIT>..HEAD --stat --oneline

# 3. Inspect exact file additions/renames/deletions and diffs for changed files only
git diff <LAST_SYNCED_COMMIT>..HEAD --name-status
git diff <LAST_SYNCED_COMMIT>..HEAD -- <specific-changed-files>

# 4. Also check uncommitted changes if working tree is dirty
git status -s
```

Then:
1. Update **only** the sections of `AGENTS.md` affected by those commits/diffs.
2. Update `Last Synced Commit` to the new `git rev-parse HEAD` (note if uncommitted changes exist) and update `Last Synced Date`.
3. Append a 1-line summary to the **Sync Changelog** table at the bottom referencing the commit hash(es).
4. Keep entries concise, factual, and scannable—avoid pasting large code blocks.

---

## 1. Project Overview

**Steam Dev Helper ML** is a university assignment web app that helps indie/Steam developers predict a game's expected **Steam positive rating** and **price tier**.

- **ML Models:** Two pre-trained `scikit-learn 1.6.1` pipelines stored in `model/`.
- **Backend:** FastAPI REST API (`backend/`) serving both models, dataset search/insights (`data/steamspy_top2.6k.csv`), and static frontend (`/app`, with `/` redirecting to `/app/index/index.html`), configured for free hosting on **Render.com** (`render.yaml`).
- **Frontend:** Static multi-page HTML/CSS/JS site (`frontend/`) styled with locally built **Tailwind CSS v3** (`frontend/tailwind.css`), connected to the backend via shared `frontend/api.js`.
- **Current Integration Status:** **Backend and frontend are fully connected.** All predictions, feature explanations, similar games, game autocomplete, and Market Insights are live from the FastAPI backend with zero dummy data.

---

## 2. Repository Structure

```text
.
├── AGENTS.md                       # This AI agent reference document
├── README.md                       # Render deploy instructions, JS fetch example, local dev setup
├── render.yaml                     # Render.com Blueprint (Python 3.11.11, Free tier, uvicorn backend.main:app)
├── requirements.txt                # Pinned Python dependencies for backend & ML models
├── .python-version                 # 3.11.11 (read by Render / pyenv)
├── package.json / package-lock.json # Node devDependencies for Tailwind CSS v3 build
├── tailwind.config.js              # Tailwind v3 theme (Material-style dark tokens + forms/container-queries plugins)
├── .gitignore                      # Ignores __pycache__, *.pyc, .venv/, .venv-old/, venv/, .env, node_modules/
├── .vscode/launch.json             # Opens frontend/index/index.html in editor browser
├── data/
│   └── steamspy_top2.6k.csv        # 2,614 top Steam games (SteamSpy) — used for insights, search, similarity, feature defaults
├── model/
│   ├── my_price_model.joblib       # 1.1 MB — sklearn Pipeline -> SVC(probability=True)
│   └── my_rating_model.joblib      # 236 KB — sklearn Pipeline -> Ridge regressor
├── backend/
│   ├── __init__.py                 # Package marker
│   ├── main.py                     # FastAPI app, lifespan (models + dataset + similarity), CORS (*), `/` redirect, `/app` StaticFiles
│   ├── data.py                     # Dataset loader, tag normalization, TIER_BINS, search, TF-IDF similarity, insights computation
│   └── api.py                      # APIRouter, GameFeatures schema, DataFrame builder, Ridge explanation, inference & data endpoints
└── frontend/
    ├── api.js                      # Shared fetch wrapper (API_BASE_URL, 70s timeout, cold-start msg, Steam label & formatting helpers)
    ├── tailwind.input.css          # @tailwind base/components/utilities source
    ├── tailwind.css                # Compiled minified Tailwind stylesheet (MUST be committed)
    ├── index/                      # Landing page (index.{html,css,js})
    ├── rating-predictor/           # Rating prediction form (rating-predictor.{html,css,js})
    ├── price-classifier/           # Price tier checker (price-classifier.{html,css,js})
    ├── results/                    # Detailed report page (results.{html,css,js})
    ├── market-insights/            # Static market benchmarks page (market-insights.{html,css,js})
    └── about/                      # Methodology & model overview page (about.{html,css,js})
```

---

## 3. ML Models (`model/`)

Both `.joblib` artifacts are `sklearn.pipeline.Pipeline` objects (`prep: ColumnTransformer` + estimator) serialized with:
- **`scikit-learn==1.6.1`**
- **NumPy 2.x** (`numpy._core` module paths — **will fail to unpickle under NumPy 1.x**)

### Shared Preprocessing Pipeline & Required Input Columns (10 columns)
Both models expect a `pandas.DataFrame` with these exact columns:

| Column | Type | Transformer | Notes |
| --- | --- | --- | --- |
| `tags_weighted` | `str` | `TfidfVectorizer` | Space-separated Steam tags (weighted by repetition if applicable) |
| `developer` | `str` | `OneHotEncoder` + `TargetEncoder` | Developer name |
| `publisher` | `str` | `OneHotEncoder` + `TargetEncoder` | Publisher name |
| `is_self_published` | `int` (0/1) | `StandardScaler` | 1 if developer == publisher |
| `is_indie` | `int` (0/1) | `StandardScaler` | 1 if Indie game |
| `is_sequel` | `int` (0/1) | `StandardScaler` | 1 if sequel |
| `tag_count` | `int` | `StandardScaler` | Number of tags |
| `log_dev_games` | `float` | `StandardScaler` | `log1p(previous developer games)` |
| `log_pub_games` | `float` | `StandardScaler` | `log1p(previous publisher games)` |
| `appid` | `int` | `StandardScaler` | Steam App ID (higher = newer release) |

### Model Outputs
- **`model/my_price_model.joblib`** (`sklearn.svm.SVC`, `kernel="rbf"`, `probability=True`):
  - Multi-class classifier with 3 exact class labels: `"Cheap ($0-15)"`, `"Mid ($20)"`, `"Premium ($30+)"`.
  - Supports both `.predict()` and `.predict_proba()`.
- **`model/my_rating_model.joblib`** (`sklearn.linear_model.Ridge`):
  - Regressor predicting positive review ratio on a `0.0–1.0` scale (training target mean ≈ `0.853`, intercept ≈ `0.783`).

---

## 4. Backend Architecture & API Contract (`backend/`)

### Separation of Concerns
- **`backend/main.py`**: Entrypoint (`uvicorn backend.main:app`). Owns `FastAPI(...)`, `@asynccontextmanager` lifespan calling `load_models()`, `data.load_data()`, and `data.build_similarity(...)`, permissive `CORSMiddleware` (`allow_origins=["*"]`, `allow_credentials=False`), `app.include_router(router)`, `GET /` redirect to `/app/index/index.html`, and `StaticFiles` mounted at `/app`.
- **`backend/data.py`**: Owns `DATA_PATH` (`data/steamspy_top2.6k.csv`), `TIER_BINS`, `normalize_tag()`, `steam_rating_label()`, `load_data()`, `build_similarity()`, `find_game()`, `game_summary()`, `search_games()`, `similar_games()`, and `compute_insights()`.
- **`backend/api.py`**: Owns `MODEL_DIR`, in-memory `models` dict, `GameFeatures` Pydantic model, `build_dataframe()`, `explain_rating()`, `friendly_label()`, `predict_price_dict()`, `predict_rating_dict()`, and `router = APIRouter()`.

### Endpoints
| Method & Path | Description |
| --- | --- |
| `GET /` | Redirects (307) to `/app/index/index.html` |
| `GET /app/*` | Static frontend files (`frontend/`) |
| `GET /api` | Service info (`status`, `models_loaded`, `dataset_loaded`, `docs`, `endpoints`) |
| `GET /health` | Health check (`{"status": "ok"}`) used by Render |
| `GET /docs` | FastAPI interactive Swagger UI |
| `GET /insights` | Precomputed dataset KPIs, price/rating distributions, top tags, tag rating deltas, top developers |
| `GET /games/search?q=&limit=8` | Substring search over the 2,614-game dataset (min 2 chars, `limit` clamped 1–20) |
| `POST /predict` | Runs **both** models + Ridge explanation + 4 similar games + `dataset_match` + normalized `input` |
| `POST /predict/price` | Price tier classification + class probabilities |
| `POST /predict/rating` | Rating regression (`0–1` clamped, `0–100%`, `rating_label`, `raw_prediction`, Ridge `explanation`) |

### Request Schema (`GameFeatures` — all fields optional)
```json
{
  "name": "My Game",
  "tags": ["Indie", "Action", "Roguelike", "Singleplayer"],
  "developer": "Indie Studio",
  "publisher": "Indie Studio"
}
```
- **Tag normalization:** When `tags` list is provided, each tag is normalized via `normalize_tag` (`re.sub(r"[^a-z0-9]+", "_", tag.lower()).strip("_")`) and deduplicated into `tags_weighted` (e.g. `"Pixel Graphics"` -> `"pixel_graphics"`). Raw `tags_weighted` is still accepted.
- **Auto-derived when omitted (`None`):** `is_self_published` (`dev == pub`), `is_indie` (`"indie" in tokens`), `is_sequel` (numeral regex on `name`), `tag_count` (`len(tokens)`), `log_dev_games` & `log_pub_games` (`log1p` of dataset counts), `appid` (dataset match's appid or max dataset appid).

### Response Shapes
- **`POST /predict/price`**:
  ```json
  {
    "predicted_price_tier": "Cheap ($0-15)",
    "probabilities": {
      "Cheap ($0-15)": 0.731,
      "Mid ($20)": 0.1638,
      "Premium ($30+)": 0.1052
    }
  }
  ```
- **`POST /predict/rating`**:
  ```json
  {
    "predicted_rating": 0.7669,
    "predicted_rating_percent": 76.69,
    "rating_label": "Mostly Positive",
    "raw_prediction": 0.7669,
    "explanation": {
      "baseline_percent": 78.3,
      "contributions": [{ "feature": "Tag: Indie", "contribution_pp": 1.25 }]
    }
  }
  ```
- **`POST /predict`**: `{"input": <10-col row + name + tags>, "price": <price_obj>, "rating": <rating_obj>, "similar_games": [...], "dataset_match": <summary | null>}`

---

## 5. Frontend Architecture (`frontend/`)

### Layout & Asset Rules
- **Per-page folder convention:** Every page lives in `frontend/<page>/<page>.{html,css,js}`.
- **Relative paths inside HTML/JS:**
  - Same-folder assets: `href="<page>.css"`, `src="<page>.js"`.
  - Shared Tailwind build: `<link rel="stylesheet" href="../tailwind.css"/>`.
  - Cross-page links: `../<target>/<target>.html` (including JS redirects in `rating-predictor.js` and `price-classifier.js`).
- **Tailwind CSS v3:** Configured in root `tailwind.config.js` (scans `./frontend/**/*.{html,js}`, dark theme with custom Material-3 color/typography tokens, `@tailwindcss/forms`, `@tailwindcss/container-queries`). External CDN fonts (`Inter`, `Material Symbols Outlined`) are still loaded from Google Fonts.
- **Shared boilerplate:** Each page's JS currently duplicates the `#mobile-menu-btn` toggle and `#account-btn` toast logic. Each page's CSS contains reset rules inside `@layer base` plus page-specific animations.

### Page Breakdown & Live API Behavior
| Page Folder | Purpose | Key DOM IDs / State | Data Source |
| --- | --- | --- | --- |
| `index/` | Landing hero, dataset snapshot card, animated `.stat-counter` (2,614 / 10 / 3) | `#snap-median-price`, `#snap-median-rating`, `#snap-free-share`, `#snap-common-tier`, `.stat-counter` | Live `GET /insights` (falls back to `—`) |
| `rating-predictor/` | Form to predict game rating & price tier | `#predictor-form`, `#game-name`, `#developer`, `#publisher`, `#tags-container`, `#tag-input`, `#form-error`, `#form-status`; supports `?tag=` | Live `POST /predict` -> saves `{input, result, source, savedAt}` to `localStorage["steamDevHelperPrediction"]` -> redirects to `../results/results.html` |
| `price-classifier/` | Price tier classifier with dataset autocomplete & example chips | `#classifier-form`, `#game-name`, `#developer`, `#publisher`, `#tags-container`, `#tag-input`, `#autocomplete-list`, `#result-panel`, `#result-probabilities`, `.example-chip` | Live `GET /games/search` + `POST /predict` -> renders 3-tier probabilities & saves `{input, result, source, savedAt}` to `localStorage` |
| `results/` | Full prediction report, Ridge feature contributions & similar games | `#results-empty`, `#results-content`, `#results-summary-pill`, `#dataset-match-note`, `#predicted-rating-text`, `#predicted-rating-label`, `.tier-box[data-tier]`, `#feature-contributions-list`, `#similar-games-grid` | Reads `localStorage["steamDevHelperPrediction"]` (shows empty state if missing or old format) |
| `market-insights/` | Live dataset benchmarks, distributions, tag deltas & top developers | `#insights-loading`, `#insights-error`, `#insights-content`, `#kpi-*`, `#price-tier-bars`, `#rating-dist-bars`, `#tag-deltas-{best,worst}`, `#top-tags-list`, `#top-developers-list` | Live `GET /insights` with bar entrance animation |
| `about/` | Dataset overview, model pipeline description, clickable 10-feature `.feature-pill` list | `.feature-pill`, `#feature-pill-detail` | Accurate static copy matching the 2,614-game dataset and Ridge/SVC models |

### Shared Frontend Helper (`frontend/api.js`)
- Loaded before each page script via `<script src="../api.js"></script>`.
- Sets `window.API_BASE_URL` to `"http://127.0.0.1:8000"` when opened via `file://` or a separate local static server (localhost/127.0.0.1 outside `/app/`), and `""` (same-origin) when served by FastAPI under `/app/` or in production (overridable before `api.js` loads).
- Exports `apiGet`, `apiPost` (70s `AbortController` timeout), `steamRatingLabel`, `escapeHtml`, `formatPrice`, `STORAGE_KEY`, and `COLD_START_MSG`.

---

## 6. Local Development, Testing & Deployment

### Python Backend (Use Python 3.11)
> **Important:** The host system Python may be 3.14, which lacks prebuilt wheels for `scikit-learn==1.6.1`. The project's `.venv/` is built with **Python 3.11** (matching `.python-version` and Render).

```bash
# Run API locally with hot reload
.venv/bin/uvicorn backend.main:app --reload

# Quick smoke test (model loading + inference without starting server)
.venv/bin/python -c "from backend.api import load_models, build_dataframe, GameFeatures, predict_price_dict, predict_rating_dict; load_models(); df = build_dataframe(GameFeatures(tags_weighted='Indie Action Roguelike')); print(predict_price_dict(df), predict_rating_dict(df))"
```

### Frontend Tailwind CSS
```bash
# One-off production CSS build (run after any Tailwind class or tailwind.config.js change)
npm run build:css

# Watch mode during UI development
npm run watch:css
```
- **Commit `frontend/tailwind.css`** whenever it changes so static hosting has up-to-date styles.

### Deployment (Render.com Free Tier)
- Defined in `render.yaml`:
  - `runtime: python`, `PYTHON_VERSION: 3.11.11`, `plan: free`
  - `buildCommand: pip install -r requirements.txt`
  - `startCommand: uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
  - `healthCheckPath: /health`
- **Cold-start caveat:** Render free instances sleep after 15 min idle (~30–50s wake-up on first request).

---

## 7. Conventions & Gotchas

- **Do not change `scikit-learn==1.6.1` or downgrade `numpy` below `2.0.2`** in `requirements.txt` unless both `.joblib` files are retrained and re-exported.
- **Keep `backend/main.py` and `backend/api.py` separated** (app wiring vs. routes/schemas/inference).
- **Keep `frontend/` organized by per-page folders** (`frontend/<page>/<page>.{html,css,js}`). When adding a new page, ensure relative links use `../<page>/<page>.html` and `../tailwind.css`, then run `npm run build:css`.
- **Keep `render.yaml`, `requirements.txt`, `.python-version`, `package.json`, and `tailwind.config.js` at repo root.**
- **Frontend security note:** `rating-predictor.js` intentionally builds tag chips with DOM APIs (`createTextNode`) to prevent XSS from user-typed tags—preserve that pattern.

---

## 8. Sync Changelog

| Date | Commit / Ref | Summary |
| --- | --- | --- |
| 2026-12-11 | `1bdfa19` (+ working tree) | Initial `AGENTS.md` created covering ML models, FastAPI `backend/`, per-page `frontend/` + Tailwind v3 build, Render config, and frontend/backend integration gaps. |
| 2026-12-11 | `1bdfa19` (+ working tree) | Standardized `rating-predictor` and `price-classifier` forms to collect `game-name`, `developer`, `publisher`, and `tags`; updated `results.js` hydration and rebuilt `frontend/tailwind.css`. |
| 2026-12-11 | `1bdfa19` (+ working tree) | Added `backend/data.py` (`data/steamspy_top2.6k.csv`), `/insights`, `/games/search`, Ridge explanations, TF-IDF similarity, `/app` static hosting, shared `frontend/api.js`; connected all frontend pages to backend, removed all dummy data, rebuilt Tailwind CSS. |
