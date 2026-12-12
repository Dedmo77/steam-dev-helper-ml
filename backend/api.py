import math
import re

import joblib
import numpy as np
import pandas as pd
from fastapi import APIRouter

from backend import data

SEQUEL_RE = re.compile(r"\b(2|3|4|5|6|7|8|9|ii|iii|iv|vi|vii|viii)\b", re.IGNORECASE)

NUM_FEATURE_LABELS = {
    "is_self_published": "Self-published",
    "is_indie": "Indie tag",
    "is_sequel": "Sequel",
    "tag_count": "Number of tags",
    "log_dev_games": "Developer's games in dataset",
    "log_pub_games": "Publisher's games in dataset",
    "appid": "Release recency (App ID)",
}


def normalize_tag(tag):
    return re.sub(r"[^a-z0-9]+", "_", str(tag).lower()).strip("_")


def steam_rating_label(pct):
    if pct >= 95.0:
        return "Overwhelmingly Positive"
    if pct >= 80.0:
        return "Very Positive"
    if pct >= 70.0:
        return "Mostly Positive"
    if pct >= 40.0:
        return "Mixed"
    if pct >= 20.0:
        return "Mostly Negative"
    return "Negative"


def similar_games(tags_weighted, exclude_name="", k=4):
    if not (tags_weighted or "").strip():
        return []
    vec = tag_vectorizer.transform([tags_weighted])
    sims = (tag_matrix @ vec.T).toarray().ravel()
    exclude_key = (exclude_name or "").strip().lower()

    results = []
    for idx in np.argsort(-sims):
        sim = float(sims[idx])
        if sim <= 0.0:
            break
        row = data.games.iloc[int(idx)]
        if exclude_key and str(row["name"]).strip().lower() == exclude_key:
            continue
        appid = int(row["appid"])
        results.append(
            {
                "appid": appid,
                "name": str(row["name"]),
                "developer": str(row["developer"]),
                "publisher": str(row["publisher"]),
                "price": round(float(row["price"]), 2),
                "rating_percent": data.rating_percent(row["rating"], 1),
                "owners": str(row["owners"]),
                "similarity": round(sim, 3),
                "store_url": f"https://store.steampowered.com/app/{appid}",
            }
        )
        if len(results) >= k:
            break
    return results


def friendly_label(feature_name):
    if feature_name.startswith("tags__"):
        raw = feature_name[len("tags__") :]
        parts = [p.replace("_", " ").title() for p in raw.split()]
        return "Tag: " + " + ".join(parts)
    if feature_name.startswith("cats_ohe__developer_"):
        val = feature_name[len("cats_ohe__developer_") :]
        return "Developer: other (rare)" if val == "infrequent_sklearn" else f"Developer: {val}"
    if feature_name.startswith("cats_ohe__publisher_"):
        val = feature_name[len("cats_ohe__publisher_") :]
        return "Publisher: other (rare)" if val == "infrequent_sklearn" else f"Publisher: {val}"
    if feature_name == "cats_te__developer":
        return "Developer track record"
    if feature_name == "cats_te__publisher":
        return "Publisher track record"
    if feature_name.startswith("nums__"):
        key = feature_name[len("nums__") :]
        return NUM_FEATURE_LABELS.get(key, key.replace("_", " ").title())
    return feature_name


def explain_rating(df, top_n=6):
    prep = rating_model.named_steps["prep"]
    est = rating_model.named_steps["model"]
    X = prep.transform(df)
    x = X.toarray()[0] if hasattr(X, "toarray") else np.asarray(X)[0]
    coef = np.asarray(est.coef_).ravel()
    names = prep.get_feature_names_out()

    items = [
        (str(name), float(val))
        for name, val in zip(names, x * coef)
        if abs(float(val)) > 1e-9
    ]
    items.sort(key=lambda pair: abs(pair[1]), reverse=True)

    return {
        "baseline_percent": round(float(est.intercept_) * 100.0, 2),
        "contributions": [
            {"feature": friendly_label(name), "contribution_pp": round(val * 100.0, 2)}
            for name, val in items[:top_n]
        ],
    }


def build_row(body):
    name = (body.get("name") or "").strip()
    dev = (body.get("developer") or "").strip() or "Unknown"
    pub = (body.get("publisher") or "").strip() or "Unknown"

    seen = set()
    tokens = []
    for raw_tag in body.get("tags") or []:
        tok = normalize_tag(raw_tag)
        if tok and tok not in seen:
            seen.add(tok)
            tokens.append(tok)
    tags_weighted = " ".join(tokens)

    matched = data.find_game(name) if name else None
    appid = int(matched["appid"]) if matched is not None else data.default_appid

    return {
        "tags_weighted": tags_weighted,
        "developer": dev,
        "publisher": pub,
        "is_self_published": int(dev.lower() == pub.lower()),
        "is_indie": int("indie" in tokens),
        "is_sequel": int(bool(SEQUEL_RE.search(name))),
        "tag_count": len(tokens),
        "log_dev_games": round(math.log1p(data.dev_counts.get(dev.lower(), 0)), 4),
        "log_pub_games": round(math.log1p(data.pub_counts.get(pub.lower(), 0)), 4),
        "appid": appid,
    }


# Load models and similarity matrix once at import time
price_model = joblib.load(data.ROOT / "model" / "my_price_model.joblib")
rating_model = joblib.load(data.ROOT / "model" / "my_rating_model.joblib")
tag_vectorizer = rating_model.named_steps["prep"].named_transformers_["tags"]
tag_matrix = tag_vectorizer.transform(data.games["tags_tfidf"].tolist())

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/insights")
def get_insights():
    return data.insights


@router.get("/tags")
def get_tags():
    return {"tags": data.tag_names}


@router.get("/games/search")
def search_games(q: str = "", limit: int = 8):
    return {"results": data.search_games(q, limit)}


@router.post("/predict")
def predict(body: dict):
    row = build_row(body)
    df = pd.DataFrame([row])

    name = (body.get("name") or "").strip()
    raw_tags = body.get("tags")
    row_input = {
        "name": name,
        "tags": list(raw_tags) if raw_tags else row["tags_weighted"].split(),
        **row,
    }

    probs = price_model.predict_proba(df)[0]
    price_res = {
        "predicted_price_tier": str(price_model.predict(df)[0]),
        "probabilities": {
            str(cls): round(float(prob), 4)
            for cls, prob in zip(price_model.classes_, probs)
        },
    }

    raw_score = float(rating_model.predict(df)[0])
    clamped = max(0.0, min(1.0, raw_score))
    pct = round(clamped * 100.0, 2)
    rating_res = {
        "predicted_rating": round(clamped, 4),
        "predicted_rating_percent": pct,
        "rating_label": steam_rating_label(pct),
        "raw_prediction": round(raw_score, 4),
        "explanation": explain_rating(df),
    }

    matched = data.find_game(name) if name else None
    return {
        "input": row_input,
        "price": price_res,
        "rating": rating_res,
        "similar_games": similar_games(row["tags_weighted"], exclude_name=name, k=4),
        "dataset_match": data.game_summary(matched) if matched is not None else None,
    }
