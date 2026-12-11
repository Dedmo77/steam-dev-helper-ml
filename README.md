# steam-dev-helper-ml

Full-stack web app serving `model/my_price_model.joblib` (price tier classifier) and `model/my_rating_model.joblib` (rating regressor) alongside data-driven market insights from `data/steamspy_top2.6k.csv` (2,614 top Steam games).

FastAPI serves both the REST API and the static frontend under a single URL (`/` redirects to `/app/index/index.html`).

## Deploy for Free on Render.com

1. Make sure `data/steamspy_top2.6k.csv` and `frontend/tailwind.css` are committed, then push to GitHub:
   ```bash
   git add .
   git commit -m "Connect frontend to FastAPI backend with dataset insights"
   git push
   ```
2. Go to [Render Dashboard](https://dashboard.render.com/) and sign in with GitHub (no credit card required for the Free tier).
3. Click **New +** -> **Blueprint** (or **Web Service**), select `steam-dev-helper-ml`, and click **Apply** / **Create Web Service**.
4. Once deployed (~2–3 minutes), open `https://<your-url>.onrender.com/` for the web app or `https://<your-url>.onrender.com/docs` for the Swagger UI.

> **Note on Render Free Tier:** Free instances spin down after 15 minutes of inactivity and take ~30–50 seconds to wake up on the first request.

## Endpoints

- `GET /` — Redirects to `/app/index/index.html` (the web frontend)
- `GET /api` — API service info and endpoint map
- `GET /health` — Health check
- `GET /docs` — Interactive Swagger UI
- `GET /insights` — Dataset KPIs, price/rating distributions, top tags, tag rating deltas, and top developers
- `GET /games/search?q=<query>&limit=8` — Substring search over the 2,614-game dataset
- `POST /predict` — Runs both models, computes Ridge feature contributions, finds 4 similar games, and returns any exact `dataset_match`
- `POST /predict/price` — Price tier classification (`Cheap ($0-15)`, `Mid ($20)`, `Premium ($30+)`) + probabilities
- `POST /predict/rating` — Positive rating regression (0–1, 0–100%, Steam rating label, Ridge explanation)

## Example API Request (JavaScript)

```js
const response = await fetch("https://<your-url>.onrender.com/predict", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "My Game",
    developer: "My Studio",
    publisher: "My Studio",
    tags: ["Indie", "Action", "Roguelike", "Singleplayer"]
  })
});

const data = await response.json();
console.log(data);
```

## Local Development

```bash
# Backend (Python 3.11 recommended)
python3.11 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn backend.main:app --reload

# Open http://127.0.0.1:8000/ in your browser

# Frontend (Tailwind CSS)
npm install
npm run build:css   # or: npm run watch:css
```

Re-run `npm run build:css` after changing Tailwind classes or `tailwind.config.js`; the output `frontend/tailwind.css` and dataset `data/steamspy_top2.6k.csv` must be committed for deployment.
