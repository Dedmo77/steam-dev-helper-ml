# Steam Dev Helper ML

A small web app that predicts a Steam game's **positive rating** and **price tier** from its tags, developer and publisher, plus market insights from 2,614 top Steam games (`data/steamspy_top2.6k.csv`).

- **Models:** `model/my_rating_model.joblib` (Ridge regressor) and `model/my_price_model.joblib` (SVC classifier: `Cheap ($0-15)`, `Mid ($20)`, `Premium ($30+)`)
- **Backend:** FastAPI (`backend/`) — serves the API and the static frontend from one URL
- **Frontend:** plain HTML/JS pages styled with Tailwind CSS (`frontend/`)

## Run Locally

```bash
# Backend (Python 3.11)
python3.11 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn backend.main:app --reload
```


```bash
# Rebuild Tailwind CSS after changing classes or tailwind.config.js
npm install
npm run build:css   # or: npm run watch:css
```

## API

| Method & Path | Description |
| --- | --- |
| `GET /` | Redirects to the web app (`/app/index/index.html`) |
| `GET /health` | Health check |
| `GET /docs` | Swagger UI |
| `GET /insights` | Dataset KPIs, price/rating distributions, top tags and developers |
| `GET /tags` | Unique Steam tag names (most common first) |
| `GET /games/search?q=<query>&limit=8` | Search games in the dataset by name |
| `POST /predict` | Rating + price tier predictions, feature contributions, 4 similar games |

Example request:

```js
const response = await fetch("/predict", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "My Game",
    developer: "My Studio",
    publisher: "My Studio",
    tags: ["Indie", "Action", "Roguelike", "Singleplayer"]
  })
});
console.log(await response.json());
```

## Deploy (Render.com Free Tier)

1. Commit everything, including `frontend/tailwind.css` and `data/steamspy_top2.6k.csv`, and push to GitHub.
2. In the [Render Dashboard](https://dashboard.render.com/), click **New +** → **Blueprint**, select this repo and click **Apply**. `render.yaml` handles the rest.
3. After ~2–3 minutes, open `https://<your-url>.onrender.com/`.

> **Note:** Free instances sleep after 15 minutes of inactivity; the first request afterwards takes ~30–50 seconds.
