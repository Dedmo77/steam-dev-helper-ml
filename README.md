# Steam Dev Helper

University course project that predicts a Steam game's positive review score and price tier based on its tags, developer, and publisher. It also shows basic market stats from a dataset of 2,614 Steam games (`data/steamspy_top2.6k.csv`).

## Stack

- **Models:** Pre-trained `scikit-learn` pipelines in `model/` (Ridge regression for review score, SVC for price tier: `Cheap ($0-15)`, `Mid ($20)`, `Premium ($30+)`).
- **Backend:** FastAPI (`backend/`) serving the JSON API and static frontend files.
- **Frontend:** Static HTML, JS, and Tailwind CSS (`frontend/`).

## Run Locally

Requires Python 3.11 (needed for the saved `scikit-learn 1.6.1` models).

```bash
python3.11 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn backend.main:app --reload
```

Open `http://127.0.0.1:8000` for the web app, or `http://127.0.0.1:8000/docs` for the API docs.

If you change Tailwind classes in the HTML/JS files, rebuild `frontend/tailwind.css`:

```bash
npm install
npm run build:css
```

## API Endpoints

- `GET /` - Redirects to `/app/index/index.html`
- `GET /health` - Health check
- `GET /insights` - Summary stats from the dataset
- `GET /tags` - List of Steam tags sorted by frequency
- `GET /games/search?q=<name>&limit=8` - Search dataset games by title
- `POST /predict` - Predicts rating and price tier, feature weights, and 4 similar games

Example `POST /predict` body:

```json
{
  "name": "My Game",
  "developer": "My Studio",
  "publisher": "My Studio",
  "tags": ["Indie", "Action", "Roguelike"]
}
```

## Deployment (Render)

1. Push the repository to GitHub (make sure `data/steamspy_top2.6k.csv` and `frontend/tailwind.css` are committed).
2. On Render, select **New -> Blueprint** and connect the repository. Render reads `render.yaml` automatically.

Free Render instances sleep after 15 minutes without traffic, so the first request after idle takes around 30-50 seconds.
