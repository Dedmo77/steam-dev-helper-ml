// Shared Navigation & Account Button Interactivity
document.addEventListener("DOMContentLoaded", () => {
  const mobileMenuBtn = document.getElementById("mobile-menu-btn");
  const mobileMenu = document.getElementById("mobile-menu");

  if (mobileMenuBtn && mobileMenu) {
    mobileMenuBtn.addEventListener("click", () => {
      const isExpanded = mobileMenuBtn.getAttribute("aria-expanded") === "true";
      mobileMenuBtn.setAttribute("aria-expanded", String(!isExpanded));
      mobileMenu.classList.toggle("hidden");
    });
  }

  const accountBtn = document.getElementById("account-btn");
  if (accountBtn) {
    accountBtn.addEventListener("click", () => {
      let toast = document.getElementById("account-toast");
      if (!toast) {
        toast = document.createElement("div");
        toast.id = "account-toast";
        toast.className = "fixed bottom-5 right-5 z-50 bg-surface-container-high border border-outline-variant text-on-surface px-4 py-3 rounded-xl shadow-lg font-body-sm text-body-sm flex items-center gap-2 transition-opacity duration-200";
        toast.innerHTML = '<span class="material-symbols-outlined text-primary text-[18px]">verified_user</span><span>Guest Developer Session Active (2,614-game SteamSpy dataset)</span>';
        document.body.appendChild(toast);
      }
      toast.classList.remove("opacity-0", "pointer-events-none");
      clearTimeout(window.__toastTimeout);
      window.__toastTimeout = setTimeout(() => {
        toast.classList.add("opacity-0", "pointer-events-none");
      }, 3000);
    });
  }
});

// Hydrate Results Page from Real Backend Prediction Payload
document.addEventListener("DOMContentLoaded", () => {
  const emptySection = document.getElementById("results-empty");
  const contentWrapper = document.getElementById("results-content");

  function showEmpty() {
    if (emptySection) emptySection.classList.remove("hidden");
    if (contentWrapper) contentWrapper.classList.add("hidden");
  }

  let savedRaw = null;
  try {
    savedRaw = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn("Could not read saved prediction:", err);
  }
  if (!savedRaw) {
    showEmpty();
    return;
  }

  let saved = null;
  try {
    saved = JSON.parse(savedRaw);
  } catch (err) {
    console.warn("Could not parse saved prediction:", err);
    showEmpty();
    return;
  }

  if (!saved || !saved.result || !saved.result.rating || !saved.result.price) {
    showEmpty();
    return;
  }

  const input = saved.input || saved.result.input || {};
  const result = saved.result;
  const rating = result.rating;
  const price = result.price;

  // Summary Pill: name • developer • publisher • first 3 tags
  const summaryPill = document.getElementById("results-summary-pill");
  if (summaryPill) {
    const tagPart = (input.tags || []).slice(0, 3).join(", ");
    const parts = [input.name, input.developer, input.publisher, tagPart].filter(Boolean);
    summaryPill.textContent = parts.join(" • ") || "—";
  }

  // Dataset Match Note
  const matchNote = document.getElementById("dataset-match-note");
  if (matchNote && result.dataset_match) {
    const m = result.dataset_match;
    const ratingStr =
      typeof m.rating_percent === "number" ? `${m.rating_percent.toFixed(1)}%` : "N/A";
    matchNote.textContent = `This game is in the dataset: actual rating ${ratingStr}, price ${formatPrice(m.price)}.`;
    matchNote.classList.remove("hidden");
  }

  // Predicted User Rating
  const ratingPct = Number(rating.predicted_rating_percent);
  const ratingLabel = rating.rating_label || steamRatingLabel(ratingPct);
  const ratingEl = document.getElementById("predicted-rating-text");
  const ratingLabelEl = document.getElementById("predicted-rating-label");
  const confLabel = document.getElementById("confidence-label");
  const confBar = document.getElementById("confidence-bar");

  if (ratingEl && !Number.isNaN(ratingPct)) {
    ratingEl.textContent = `${ratingPct.toFixed(1)}%`;
  }
  if (ratingLabelEl) {
    ratingLabelEl.textContent = ratingLabel;
  }
  if (confLabel && !Number.isNaN(ratingPct)) {
    confLabel.textContent = `${ratingPct.toFixed(1)}%`;
  }
  if (confBar && !Number.isNaN(ratingPct)) {
    confBar.style.width = `${Math.max(0, Math.min(100, ratingPct))}%`;
  }

  // Recommended Price Tier Boxes (3 exact model classes)
  const probs = price.probabilities || {};
  const predictedTier = price.predicted_price_tier;
  document.querySelectorAll(".tier-box").forEach((box) => {
    const tierName = box.dataset.tier;
    const isSelected = tierName === predictedTier;
    const title = box.querySelector(".tier-title");
    const probEl = box.querySelector(".tier-price");
    const pVal = probs[tierName];
    if (probEl) {
      probEl.textContent =
        typeof pVal === "number" ? `${(pVal * 100).toFixed(1)}%` : "—";
    }
    if (isSelected) {
      box.className =
        "tier-box bg-primary-container border border-primary rounded-lg p-3 text-center space-y-1";
      if (title) {
        title.className = "tier-title font-label-md text-label-md text-on-primary-container";
      }
      if (probEl) {
        probEl.className =
          "tier-price font-body-sm text-body-sm text-on-primary-container font-semibold";
      }
    } else {
      box.className =
        "tier-box bg-surface-container-lowest border border-outline-variant rounded-lg p-3 text-center space-y-1";
      if (title) {
        title.className = "tier-title font-label-md text-label-md text-on-surface-variant";
      }
      if (probEl) {
        probEl.className = "tier-price font-body-sm text-body-sm text-on-surface";
      }
    }
  });

  // Why This Prediction? (Ridge Contributions)
  const captionEl = document.getElementById("explanation-caption");
  const listEl = document.getElementById("feature-contributions-list");
  const explanation = rating.explanation || {};
  const contributions = explanation.contributions || [];

  if (captionEl && typeof explanation.baseline_percent === "number") {
    captionEl.textContent = `Contributions of the rating model (Ridge) relative to its baseline of ${explanation.baseline_percent.toFixed(1)}%`;
  }

  if (listEl) {
    listEl.replaceChildren();
    if (contributions.length === 0) {
      const empty = document.createElement("p");
      empty.className = "font-body-sm text-body-sm text-on-surface-variant";
      empty.textContent = "No non-zero feature contributions were recorded for this input.";
      listEl.appendChild(empty);
    } else {
      const maxAbs = Math.max(
        ...contributions.map((c) => Math.abs(Number(c.contribution_pp) || 0)),
        0.01
      );
      contributions.forEach((item) => {
        const val = Number(item.contribution_pp) || 0;
        const isPos = val >= 0;
        const widthPct = Math.max(4, Math.min(100, (Math.abs(val) / maxAbs) * 100));

        const row = document.createElement("div");
        row.className = "grid grid-cols-12 items-center gap-4";

        const nameEl = document.createElement("div");
        nameEl.className = "col-span-5 sm:col-span-4 font-body-sm text-body-sm text-on-surface truncate";
        nameEl.textContent = item.feature;
        nameEl.title = item.feature;

        const barWrap = document.createElement("div");
        barWrap.className = "col-span-5 sm:col-span-6";
        const track = document.createElement("div");
        track.className = "w-full h-2 bg-surface-container-lowest rounded-full overflow-hidden";
        const bar = document.createElement("div");
        bar.className = isPos
          ? "h-full bg-primary-container rounded-full"
          : "h-full bg-secondary rounded-full";
        bar.style.width = `${widthPct.toFixed(1)}%`;
        track.appendChild(bar);
        barWrap.appendChild(track);

        const valEl = document.createElement("div");
        valEl.className = isPos
          ? "col-span-2 text-right font-label-md text-label-md text-primary whitespace-nowrap"
          : "col-span-2 text-right font-label-md text-label-md text-secondary whitespace-nowrap";
        valEl.textContent = `${isPos ? "+" : ""}${val.toFixed(2)} pp`;

        row.append(nameEl, barWrap, valEl);
        listEl.appendChild(row);
      });
    }
  }

  // Similar Games
  const simGrid = document.getElementById("similar-games-grid");
  const simGames = result.similar_games || [];
  if (simGrid) {
    simGrid.replaceChildren();
    if (simGames.length === 0) {
      const empty = document.createElement("p");
      empty.className = "col-span-full font-body-sm text-body-sm text-on-surface-variant";
      empty.textContent = "No similar games found in the dataset for these tags.";
      simGrid.appendChild(empty);
    } else {
      simGames.forEach((game) => {
        const card = document.createElement("a");
        card.href = game.store_url;
        card.target = "_blank";
        card.rel = "noopener";
        card.className =
          "group bg-surface-container-low border border-outline-variant hover:border-primary/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors";

        const top = document.createElement("div");
        top.className = "space-y-1";

        const titleEl = document.createElement("h3");
        titleEl.className =
          "font-title-md text-title-md text-on-surface group-hover:text-primary transition-colors";
        titleEl.textContent = game.name;

        const devEl = document.createElement("p");
        devEl.className = "font-body-sm text-body-sm text-on-surface-variant truncate";
        devEl.textContent = game.developer || "Unknown";

        const ratingStr =
          typeof game.rating_percent === "number"
            ? `${game.rating_percent.toFixed(1)}% · ${steamRatingLabel(game.rating_percent)}`
            : "Unrated";
        const ratingP = document.createElement("p");
        ratingP.className = "font-body-sm text-body-sm text-primary pt-1";
        ratingP.textContent = ratingStr;

        top.append(titleEl, devEl, ratingP);

        const bottom = document.createElement("div");
        bottom.className =
          "pt-2 border-t border-outline-variant flex items-center justify-between gap-2";

        const priceP = document.createElement("span");
        priceP.className = "font-label-lg text-label-lg text-on-surface";
        priceP.textContent = formatPrice(game.price);

        const ownersP = document.createElement("span");
        ownersP.className = "font-body-sm text-body-sm text-on-surface-variant truncate";
        ownersP.textContent = game.owners || "";

        bottom.append(priceP, ownersP);
        card.append(top, bottom);
        simGrid.appendChild(card);
      });
    }
  }
});
