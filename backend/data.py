import json
import re
from pathlib import Path
from typing import Any, Optional

import numpy as np
import pandas as pd

DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "steamspy_top2.6k.csv"

TIER_BINS = {
    "free": {
        "label": "Free-to-play (not a model class)",
        "range": "$0",
    },
    "cheap": {
        "label": "Cheap ($0-15)",
        "range": "$0.01–$15.00",
        "max_inclusive": 15.00,
    },
    "mid": {
        "label": "Mid ($20)",
        "range": "$15.01–$24.99",
        "min_exclusive": 15.00,
        "max_exclusive": 25.00,
    },
    "premium": {
        "label": "Premium ($30+)",
        "range": "$25.00+",
        "min_inclusive": 25.00,
    },
}

state: dict[str, Any] = {}


def normalize_tag(tag: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(tag).lower()).strip("_")


def steam_rating_label(pct: float) -> str:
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


def _parse_tags_json(raw: Any) -> list[str]:
    if not isinstance(raw, str) or not raw.strip():
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return [str(k) for k in parsed.keys()]
    except Exception:
        pass
    return []


def _classify_paid_tier(price: float) -> Optional[str]:
    if price <= 0:
        return None
    if price <= TIER_BINS["cheap"]["max_inclusive"]:
        return TIER_BINS["cheap"]["label"]
    if price < TIER_BINS["premium"]["min_inclusive"]:
        return TIER_BINS["mid"]["label"]
    return TIER_BINS["premium"]["label"]


def _safe_rating_percent(val: Any, decimals: int = 1) -> Optional[float]:
    if val is None or pd.isna(val):
        return None
    return round(float(val) * 100.0, decimals)


def load_data() -> None:
    df = pd.read_csv(DATA_PATH)
    df["developer"] = df["developer"].fillna("").astype(str)
    df["publisher"] = df["publisher"].fillna("").astype(str)
    df["name"] = df["name"].fillna("").astype(str)
    df["owners"] = df["owners"].fillna("").astype(str)
    df["tags_tfidf"] = df["tags_tfidf"].fillna("").astype(str)
    df["tags_json"] = df["tags_json"].fillna("{}").astype(str)

    reviews = df["positive"].astype(int) + df["negative"].astype(int)
    df["reviews"] = reviews
    df["rating"] = np.where(reviews > 0, df["positive"].astype(float) / reviews.astype(float), np.nan)
    df["price"] = df["initialprice_cents"].astype(float) / 100.0
    df["tags_list"] = [_parse_tags_json(raw) for raw in df["tags_json"].tolist()]
    df["paid_tier"] = [_classify_paid_tier(p) for p in df["price"].tolist()]

    dev_lower = df["developer"].str.strip().str.lower()
    pub_lower = df["publisher"].str.strip().str.lower()
    dev_counts = {str(k): int(v) for k, v in dev_lower[dev_lower != ""].value_counts().items()}
    pub_counts = {str(k): int(v) for k, v in pub_lower[pub_lower != ""].value_counts().items()}

    name_index: dict[str, int] = {}
    for idx, name in enumerate(df["name"].tolist()):
        key = name.strip().lower()
        if key and key not in name_index:
            name_index[key] = idx

    state["df"] = df
    state["dev_counts"] = dev_counts
    state["pub_counts"] = pub_counts
    state["name_index"] = name_index
    state["default_appid"] = int(df["appid"].max())
    state["insights"] = compute_insights(df)


def clear_data() -> None:
    state.clear()


def build_similarity(vectorizer: Any) -> None:
    df = state.get("df")
    if df is None:
        return
    state["tag_matrix"] = vectorizer.transform(df["tags_tfidf"].tolist())


def find_game(name: str) -> Optional[pd.Series]:
    df = state.get("df")
    name_index = state.get("name_index")
    if df is None or name_index is None:
        return None
    key = (name or "").strip().lower()
    if not key:
        return None
    idx = name_index.get(key)
    if idx is None:
        return None
    return df.iloc[idx]


def game_summary(row: pd.Series) -> dict[str, Any]:
    appid = int(row["appid"])
    return {
        "appid": appid,
        "name": str(row["name"]),
        "developer": str(row["developer"]),
        "publisher": str(row["publisher"]),
        "tags": list(row["tags_list"]),
        "price": round(float(row["price"]), 2),
        "rating_percent": _safe_rating_percent(row["rating"], 1),
        "reviews": int(row["reviews"]),
        "owners": str(row["owners"]),
        "store_url": f"https://store.steampowered.com/app/{appid}",
    }


def search_games(q: str, limit: int = 8) -> list[dict[str, Any]]:
    df = state.get("df")
    if df is None:
        return []
    query = (q or "").strip().lower()
    if len(query) < 2:
        return []

    names_lower = df["name"].str.lower()
    mask = names_lower.str.contains(query, regex=False)
    matched = df.loc[mask]
    if matched.empty:
        return []

    starts_rank = (~matched["name"].str.lower().str.startswith(query)).astype(int)
    ordered = matched.assign(_starts=starts_rank).sort_values(
        by=["_starts", "rank"], ascending=[True, True]
    )
    return [game_summary(row) for _, row in ordered.head(limit).iterrows()]


def similar_games(
    tags_weighted: str,
    vectorizer: Any,
    exclude_name: str = "",
    k: int = 4,
) -> list[dict[str, Any]]:
    df = state.get("df")
    tag_matrix = state.get("tag_matrix")
    if df is None or tag_matrix is None or not (tags_weighted or "").strip():
        return []

    vec = vectorizer.transform([tags_weighted])
    sims = (tag_matrix @ vec.T).toarray().ravel()
    exclude_key = (exclude_name or "").strip().lower()

    order = np.argsort(-sims)
    results: list[dict[str, Any]] = []
    for idx in order:
        sim = float(sims[idx])
        if sim <= 0.0:
            break
        row = df.iloc[int(idx)]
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
                "rating_percent": _safe_rating_percent(row["rating"], 1),
                "owners": str(row["owners"]),
                "similarity": round(sim, 3),
                "store_url": f"https://store.steampowered.com/app/{appid}",
            }
        )
        if len(results) >= k:
            break
    return results


def compute_insights(df: pd.DataFrame) -> dict[str, Any]:
    total_games = int(len(df))
    free_df = df.loc[df["price"] <= 0]
    paid_df = df.loc[df["price"] > 0]
    rated_df = df.loc[(df["reviews"] >= 50) & df["rating"].notna()]

    free_count = int(len(free_df))
    paid_count = int(len(paid_df))

    dev_nunique = int(df.loc[df["developer"].str.strip() != "", "developer"].nunique())
    pub_nunique = int(df.loc[df["publisher"].str.strip() != "", "publisher"].nunique())

    median_price_paid = round(float(paid_df["price"].median()), 2) if paid_count else 0.0
    mean_price_paid = round(float(paid_df["price"].mean()), 2) if paid_count else 0.0
    median_rating_pct = round(float(rated_df["rating"].median()) * 100.0, 1) if len(rated_df) else 0.0
    mean_rating_pct = round(float(rated_df["rating"].mean()) * 100.0, 1) if len(rated_df) else 0.0
    free_share_pct = round((free_count / total_games) * 100.0, 1) if total_games else 0.0

    # Price tiers: Free, Cheap, Mid, Premium
    paid_tier_specs = [
        ("cheap", TIER_BINS["cheap"]["label"], TIER_BINS["cheap"]["range"]),
        ("mid", TIER_BINS["mid"]["label"], TIER_BINS["mid"]["range"]),
        ("premium", TIER_BINS["premium"]["label"], TIER_BINS["premium"]["range"]),
    ]

    price_tiers: list[dict[str, Any]] = [
        {
            "label": TIER_BINS["free"]["label"],
            "range": TIER_BINS["free"]["range"],
            "count": free_count,
            "share_percent": free_share_pct,
        }
    ]

    best_tier_label = ""
    best_tier_count = -1
    rating_by_tier: list[dict[str, Any]] = []

    for _key, label, range_str in paid_tier_specs:
        tier_df = paid_df.loc[paid_df["paid_tier"] == label]
        cnt = int(len(tier_df))
        if cnt > best_tier_count:
            best_tier_count = cnt
            best_tier_label = label
        price_tiers.append(
            {
                "label": label,
                "range": range_str,
                "count": cnt,
                "share_percent": round((cnt / total_games) * 100.0, 1) if total_games else 0.0,
                "share_of_paid_percent": round((cnt / paid_count) * 100.0, 1) if paid_count else 0.0,
            }
        )
        tier_rated = tier_df.loc[(tier_df["reviews"] >= 50) & tier_df["rating"].notna()]
        avg_r = round(float(tier_rated["rating"].mean()) * 100.0, 1) if len(tier_rated) else None
        rating_by_tier.append(
            {
                "label": label,
                "range": range_str,
                "avg_rating_percent": avg_r,
                "rated_games": int(len(tier_rated)),
            }
        )

    # Tag aggregations
    tag_stats: dict[str, dict[str, Any]] = {}
    for tags_list, rating_val, reviews_val, price_val in zip(
        df["tags_list"].tolist(),
        df["rating"].tolist(),
        df["reviews"].tolist(),
        df["price"].tolist(),
    ):
        seen_in_game: set[str] = set()
        for tag in tags_list:
            if tag in seen_in_game:
                continue
            seen_in_game.add(tag)
            entry = tag_stats.get(tag)
            if entry is None:
                entry = {"games": 0, "ratings": [], "paid_prices": []}
                tag_stats[tag] = entry
            entry["games"] += 1
            if reviews_val >= 50 and not pd.isna(rating_val):
                entry["ratings"].append(float(rating_val) * 100.0)
            if price_val > 0:
                entry["paid_prices"].append(float(price_val))

    top_tags_raw = sorted(tag_stats.items(), key=lambda kv: kv[1]["games"], reverse=True)[:10]
    top_tags = [
        {
            "tag": str(tag),
            "games": int(info["games"]),
            "avg_rating_percent": round(float(np.mean(info["ratings"])), 1) if info["ratings"] else None,
            "median_price_paid": round(float(np.median(info["paid_prices"])), 2) if info["paid_prices"] else None,
        }
        for tag, info in top_tags_raw
    ]

    overall_mean_rating = float(rated_df["rating"].mean()) * 100.0 if len(rated_df) else 0.0
    delta_candidates = []
    for tag, info in tag_stats.items():
        if info["games"] >= 100 and info["ratings"]:
            avg_r = float(np.mean(info["ratings"]))
            delta = avg_r - overall_mean_rating
            delta_candidates.append(
                {
                    "tag": str(tag),
                    "games": int(info["games"]),
                    "avg_rating_percent": round(avg_r, 1),
                    "delta_pp": round(delta, 1),
                }
            )
    delta_candidates.sort(key=lambda x: x["delta_pp"], reverse=True)
    best_tags = delta_candidates[:5]
    worst_tags = sorted(delta_candidates[-5:], key=lambda x: x["delta_pp"]) if len(delta_candidates) >= 5 else []

    # Rating distribution (games with >= 50 reviews)
    rated_total = int(len(rated_df))
    rated_pcts = rated_df["rating"].astype(float) * 100.0
    rating_buckets = [
        ("Overwhelmingly Positive (95%+)", int((rated_pcts >= 95.0).sum())),
        ("Very Positive (80–95%)", int(((rated_pcts >= 80.0) & (rated_pcts < 95.0)).sum())),
        ("Mostly Positive (70–80%)", int(((rated_pcts >= 70.0) & (rated_pcts < 80.0)).sum())),
        ("Mixed (40–70%)", int(((rated_pcts >= 40.0) & (rated_pcts < 70.0)).sum())),
        ("Negative (<40%)", int((rated_pcts < 40.0).sum())),
    ]
    rating_distribution = [
        {
            "label": label,
            "count": cnt,
            "share_percent": round((cnt / rated_total) * 100.0, 1) if rated_total else 0.0,
        }
        for label, cnt in rating_buckets
    ]

    # Top developers (8 most prolific)
    non_empty_devs = df.loc[df["developer"].str.strip() != ""]
    top_dev_counts = non_empty_devs["developer"].value_counts().head(8)
    top_developers = []
    for dev_name, cnt in top_dev_counts.items():
        dev_rows = non_empty_devs.loc[non_empty_devs["developer"] == dev_name]
        dev_rated = dev_rows.loc[(dev_rows["reviews"] >= 50) & dev_rows["rating"].notna()]
        avg_r = round(float(dev_rated["rating"].mean()) * 100.0, 1) if len(dev_rated) else None
        top_developers.append(
            {
                "developer": str(dev_name),
                "games": int(cnt),
                "avg_rating_percent": avg_r,
            }
        )

    return {
        "dataset": {
            "source": "SteamSpy top games",
            "games": total_games,
            "developers": dev_nunique,
            "publishers": pub_nunique,
            "free_games": free_count,
            "paid_games": paid_count,
        },
        "kpis": {
            "median_price_paid": median_price_paid,
            "mean_price_paid": mean_price_paid,
            "median_rating_percent": median_rating_pct,
            "mean_rating_percent": mean_rating_pct,
            "free_share_percent": free_share_pct,
            "most_common_tier": best_tier_label,
        },
        "price_tiers": price_tiers,
        "rating_by_tier": rating_by_tier,
        "top_tags": top_tags,
        "tag_rating_deltas": {
            "best": best_tags,
            "worst": worst_tags,
        },
        "rating_distribution": rating_distribution,
        "top_developers": top_developers,
    }
