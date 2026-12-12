from collections import Counter
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent

FREE_LABEL = "Free-to-play (not a model class)"
FREE_RANGE = "$0"
CHEAP = "Cheap ($0-15)"
CHEAP_RANGE = "$0.01–$15.00"
MID = "Mid ($20)"
MID_RANGE = "$15.01–$24.99"
PREMIUM = "Premium ($30+)"
PREMIUM_RANGE = "$25.00+"


def parse_tags_json(raw):
    if not isinstance(raw, str) or not raw.strip():
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return [str(k) for k in parsed.keys()]
    except Exception:
        pass
    return []


def classify_paid_tier(price):
    if price <= 0:
        return None
    if price <= 15.00:
        return CHEAP
    if price < 25.00:
        return MID
    return PREMIUM


def rating_percent(val, decimals=1):
    if val is None or pd.isna(val):
        return None
    return round(float(val) * 100.0, decimals)


def find_game(name):
    key = (name or "").strip().lower()
    idx = name_index.get(key) if key else None
    return games.iloc[idx] if idx is not None else None


def game_summary(row):
    appid = int(row["appid"])
    return {
        "appid": appid,
        "name": str(row["name"]),
        "developer": str(row["developer"]),
        "publisher": str(row["publisher"]),
        "tags": list(row["tags_list"]),
        "price": round(float(row["price"]), 2),
        "rating_percent": rating_percent(row["rating"], 1),
        "reviews": int(row["reviews"]),
        "owners": str(row["owners"]),
        "store_url": f"https://store.steampowered.com/app/{appid}",
    }


def search_games(q, limit=8):
    query = (q or "").strip().lower()
    if len(query) < 2:
        return []

    clamped_limit = max(1, min(20, int(limit)))
    matched = games.loc[games["name"].str.lower().str.contains(query, regex=False)]
    if matched.empty:
        return []

    starts_rank = (~matched["name"].str.lower().str.startswith(query)).astype(int)
    ordered = matched.assign(_starts=starts_rank).sort_values(
        by=["_starts", "rank"], ascending=[True, True]
    )
    return [game_summary(row) for _, row in ordered.head(clamped_limit).iterrows()]


def compute_insights(df):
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

    price_tiers = [
        {
            "label": FREE_LABEL,
            "range": FREE_RANGE,
            "count": free_count,
            "share_percent": free_share_pct,
        }
    ]

    best_tier_label = ""
    best_tier_count = -1
    rating_by_tier = []

    for label, range_str in [(CHEAP, CHEAP_RANGE), (MID, MID_RANGE), (PREMIUM, PREMIUM_RANGE)]:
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

    tag_stats = {}
    for tags_list, rating_val, reviews_val, price_val in zip(
        df["tags_list"].tolist(),
        df["rating"].tolist(),
        df["reviews"].tolist(),
        df["price"].tolist(),
    ):
        for tag in set(tags_list):
            entry = tag_stats.setdefault(tag, {"games": 0, "ratings": [], "paid_prices": []})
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
            delta_candidates.append(
                {
                    "tag": str(tag),
                    "games": int(info["games"]),
                    "avg_rating_percent": round(avg_r, 1),
                    "delta_pp": round(avg_r - overall_mean_rating, 1),
                }
            )
    delta_candidates.sort(key=lambda x: x["delta_pp"], reverse=True)
    best_tags = delta_candidates[:5]
    worst_tags = sorted(delta_candidates[-5:], key=lambda x: x["delta_pp"]) if len(delta_candidates) >= 5 else []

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

    non_empty_devs = df.loc[df["developer"].str.strip() != ""]
    top_developers = []
    for dev_name, cnt in non_empty_devs["developer"].value_counts().head(8).items():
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
        "tag_rating_deltas": {"best": best_tags, "worst": worst_tags},
        "rating_distribution": rating_distribution,
        "top_developers": top_developers,
    }


# Load dataset once at import time
games = pd.read_csv(ROOT / "data" / "steamspy_top2.6k.csv")
for col in ("developer", "publisher", "name", "owners", "tags_tfidf"):
    games[col] = games[col].fillna("").astype(str)
games["tags_json"] = games["tags_json"].fillna("{}").astype(str)

games["reviews"] = games["positive"].astype(int) + games["negative"].astype(int)
games["rating"] = np.where(
    games["reviews"] > 0,
    games["positive"].astype(float) / games["reviews"].astype(float),
    np.nan,
)
games["price"] = games["initialprice_cents"].astype(float) / 100.0
games["tags_list"] = [parse_tags_json(raw) for raw in games["tags_json"].tolist()]
games["paid_tier"] = [classify_paid_tier(p) for p in games["price"].tolist()]

dev_lower = games["developer"].str.strip().str.lower()
pub_lower = games["publisher"].str.strip().str.lower()
dev_counts = {str(k): int(v) for k, v in dev_lower[dev_lower != ""].value_counts().items()}
pub_counts = {str(k): int(v) for k, v in pub_lower[pub_lower != ""].value_counts().items()}

name_index = {}
for idx, name in enumerate(games["name"].tolist()):
    key = name.strip().lower()
    if key and key not in name_index:
        name_index[key] = idx

default_appid = int(games["appid"].max())
tag_names = [tag for tag, _ in Counter(t for tags in games["tags_list"] for t in set(tags)).most_common()]
insights = compute_insights(games)
