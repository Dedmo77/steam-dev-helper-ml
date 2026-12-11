import math
import re
from pathlib import Path
from typing import Any, Optional

import joblib
import numpy as np
import pandas as pd
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from backend import data

MODEL_DIR = Path(__file__).resolve().parent.parent / "model"
PRICE_MODEL_PATH = MODEL_DIR / "my_price_model.joblib"
RATING_MODEL_PATH = MODEL_DIR / "my_rating_model.joblib"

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

models: dict[str, Any] = {}
router = APIRouter()


def load_models() -> None:
    models["price"] = joblib.load(PRICE_MODEL_PATH)
    models["rating"] = joblib.load(RATING_MODEL_PATH)


def clear_models() -> None:
    models.clear()


class GameFeatures(BaseModel):
    name: str = Field(default="", description="Optional Steam game title.", examples=["Hades II"])
    tags: Optional[list[str]] = Field(
        default=None,
        description="List of human-readable Steam tags; normalized to model tokens automatically.",
        examples=[["Roguelike", "Action", "Indie"]],
    )
    tags_weighted: str = Field(
        default="",
        description="Space-separated normalized Steam tags (used if `tags` list is omitted).",
        examples=["indie action rogue_like singleplayer"],
    )
    developer: str = Field(default="Unknown", examples=["Supergiant Games"])
    publisher: str = Field(default="Unknown", examples=["Supergiant Games"])
    is_self_published: Optional[int] = Field(
        default=None,
        description="1 if self-published, 0 otherwise. Auto-derived from developer == publisher if omitted.",
    )
    is_indie: Optional[int] = Field(
        default=None,
        description="1 if Indie game, 0 otherwise. Auto-derived from tags if omitted.",
    )
    is_sequel: Optional[int] = Field(
        default=None,
        description="1 if sequel, 0 otherwise. Auto-derived from game name if omitted.",
    )
    tag_count: Optional[int] = Field(
        default=None,
        description="Number of tags. Auto-derived from tags if omitted.",
    )
    log_dev_games: Optional[float] = Field(
        default=None,
        description="log1p(previous developer games in dataset). Auto-derived if omitted.",
    )
    log_pub_games: Optional[float] = Field(
        default=None,
        description="log1p(previous publisher games in dataset). Auto-derived if omitted.",
    )
    appid: Optional[int] = Field(
        default=None,
        description="Steam App ID (higher = newer release). Auto-derived from dataset match or newest appid.",
    )


def build_dataframe(features: GameFeatures) -> pd.DataFrame:
    name = (features.name or "").strip()
    dev = (features.developer or "").strip() or "Unknown"
    pub = (features.publisher or "").strip() or "Unknown"

    if features.tags:
        seen: set[str] = set()
        tokens: list[str] = []
        for raw_tag in features.tags:
            tok = data.normalize_tag(raw_tag)
            if tok and tok not in seen:
                seen.add(tok)
                tokens.append(tok)
        tags_weighted = " ".join(tokens)
    else:
        tokens = (features.tags_weighted or "").strip().lower().split()
        tags_weighted = " ".join(tokens)

    is_self_published = (
        features.is_self_published
        if features.is_self_published is not None
        else int(dev.lower() == pub.lower())
    )
    is_indie = (
        features.is_indie
        if features.is_indie is not None
        else int("indie" in tokens)
    )
    is_sequel = (
        features.is_sequel
        if features.is_sequel is not None
        else int(bool(SEQUEL_RE.search(name)))
    )
    tag_count = (
        features.tag_count
        if features.tag_count is not None
        else len(tokens)
    )

    dev_counts = data.state.get("dev_counts", {})
    pub_counts = data.state.get("pub_counts", {})

    log_dev_games = (
        float(features.log_dev_games)
        if features.log_dev_games is not None
        else math.log1p(dev_counts.get(dev.lower(), 0))
    )
    log_pub_games = (
        float(features.log_pub_games)
        if features.log_pub_games is not None
        else math.log1p(pub_counts.get(pub.lower(), 0))
    )

    if features.appid is not None:
        appid = int(features.appid)
    else:
        matched = data.find_game(name) if name else None
        if matched is not None:
            appid = int(matched["appid"])
        else:
            appid = int(data.state.get("default_appid", 2500000))

    row = {
        "tags_weighted": tags_weighted,
        "developer": dev,
        "publisher": pub,
        "is_self_published": int(is_self_published),
        "is_indie": int(is_indie),
        "is_sequel": int(is_sequel),
        "tag_count": int(tag_count),
        "log_dev_games": round(float(log_dev_games), 4),
        "log_pub_games": round(float(log_pub_games), 4),
        "appid": int(appid),
    }
    return pd.DataFrame([row])


def friendly_label(feature_name: str) -> str:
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


def explain_rating(df: pd.DataFrame, top_n: int = 6) -> dict[str, Any]:
    model = models.get("rating")
    if model is None:
        return {"baseline_percent": 0.0, "contributions": []}

    prep = model.named_steps["prep"]
    est = model.named_steps["model"]
    X = prep.transform(df)
    x = X.toarray()[0] if hasattr(X, "toarray") else np.asarray(X)[0]
    coef = np.asarray(est.coef_).ravel()
    names = prep.get_feature_names_out()

    contribs = x * coef
    items = []
    for name, val in zip(names, contribs):
        fval = float(val)
        if abs(fval) > 1e-9:
            items.append((str(name), fval))
    items.sort(key=lambda pair: abs(pair[1]), reverse=True)

    return {
        "baseline_percent": round(float(est.intercept_) * 100.0, 2),
        "contributions": [
            {
                "feature": friendly_label(name),
                "contribution_pp": round(val * 100.0, 2),
            }
            for name, val in items[:top_n]
        ],
    }


def predict_price_dict(df: pd.DataFrame) -> dict[str, Any]:
    model = models.get("price")
    if model is None:
        raise HTTPException(status_code=503, detail="Price model not loaded")

    pred = str(model.predict(df)[0])
    result: dict[str, Any] = {"predicted_price_tier": pred}

    if hasattr(model, "predict_proba"):
        probs = model.predict_proba(df)[0]
        classes = [str(c) for c in model.classes_]
        result["probabilities"] = {
            cls: round(float(prob), 4) for cls, prob in zip(classes, probs)
        }
    return result


def predict_rating_dict(df: pd.DataFrame) -> dict[str, Any]:
    model = models.get("rating")
    if model is None:
        raise HTTPException(status_code=503, detail="Rating model not loaded")

    raw_score = float(model.predict(df)[0])
    clamped = max(0.0, min(1.0, raw_score))
    pct = round(clamped * 100.0, 2)
    return {
        "predicted_rating": round(clamped, 4),
        "predicted_rating_percent": pct,
        "rating_label": data.steam_rating_label(pct),
        "raw_prediction": round(raw_score, 4),
        "explanation": explain_rating(df),
    }


@router.get("/api")
def api_info():
    return {
        "status": "ok",
        "models_loaded": list(models.keys()),
        "dataset_loaded": "df" in data.state,
        "docs": "/docs",
        "endpoints": {
            "both": "POST /predict",
            "price": "POST /predict/price",
            "rating": "POST /predict/rating",
            "insights": "GET /insights",
            "search": "GET /games/search?q=<query>&limit=8",
            "health": "GET /health",
        },
    }


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/insights")
def get_insights():
    insights = data.state.get("insights")
    if insights is None:
        raise HTTPException(status_code=503, detail="Dataset not loaded")
    return insights


@router.get("/games/search")
def search_games_endpoint(
    q: str = Query(default="", description="Game name search query (min 2 chars)."),
    limit: int = Query(default=8, description="Maximum number of results (1-20)."),
):
    if "df" not in data.state:
        raise HTTPException(status_code=503, detail="Dataset not loaded")
    clamped_limit = max(1, min(20, int(limit)))
    return {"results": data.search_games(q, limit=clamped_limit)}


@router.post("/predict")
def predict_all(features: GameFeatures):
    df = build_dataframe(features)
    row_dict = df.iloc[0].to_dict()
    row_input = {
        "name": (features.name or "").strip(),
        "tags": list(features.tags) if features.tags else row_dict["tags_weighted"].split(),
        "tags_weighted": str(row_dict["tags_weighted"]),
        "developer": str(row_dict["developer"]),
        "publisher": str(row_dict["publisher"]),
        "is_self_published": int(row_dict["is_self_published"]),
        "is_indie": int(row_dict["is_indie"]),
        "is_sequel": int(row_dict["is_sequel"]),
        "tag_count": int(row_dict["tag_count"]),
        "log_dev_games": float(row_dict["log_dev_games"]),
        "log_pub_games": float(row_dict["log_pub_games"]),
        "appid": int(row_dict["appid"]),
    }

    price_res = predict_price_dict(df)
    rating_res = predict_rating_dict(df)

    rating_model = models.get("rating")
    vectorizer = rating_model.named_steps["prep"].named_transformers_["tags"] if rating_model is not None else None
    sim_games = (
        data.similar_games(row_input["tags_weighted"], vectorizer, exclude_name=row_input["name"], k=4)
        if vectorizer is not None and "tag_matrix" in data.state
        else []
    )
    matched_row = data.find_game(row_input["name"]) if row_input["name"] else None
    dataset_match = data.game_summary(matched_row) if matched_row is not None else None

    return {
        "input": row_input,
        "price": price_res,
        "rating": rating_res,
        "similar_games": sim_games,
        "dataset_match": dataset_match,
    }


@router.post("/predict/price")
def predict_price(features: GameFeatures):
    df = build_dataframe(features)
    return predict_price_dict(df)


@router.post("/predict/rating")
def predict_rating(features: GameFeatures):
    df = build_dataframe(features)
    return predict_rating_dict(df)
