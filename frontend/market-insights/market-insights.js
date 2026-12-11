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

// Data-Driven Market Insights
document.addEventListener("DOMContentLoaded", async () => {
  const loadingEl = document.getElementById("insights-loading");
  const loadingMsgEl = document.getElementById("insights-loading-msg");
  const errorEl = document.getElementById("insights-error");
  const errorMsgEl = document.getElementById("insights-error-msg");
  const contentEl = document.getElementById("insights-content");

  if (loadingMsgEl) {
    loadingMsgEl.textContent = COLD_START_MSG;
  }

  function createBarRow(leftText, rightText, widthPct, subText = "") {
    const wrap = document.createElement("div");
    wrap.className = "space-y-1.5";

    const header = document.createElement("div");
    header.className = "flex items-baseline justify-between gap-3";

    const left = document.createElement("div");
    left.className = "min-w-0";
    const titleSpan = document.createElement("span");
    titleSpan.className = "font-body-md text-body-md text-on-surface";
    titleSpan.textContent = leftText;
    left.appendChild(titleSpan);
    if (subText) {
      const subSpan = document.createElement("span");
      subSpan.className = "ml-2 font-body-sm text-body-sm text-on-surface-variant";
      subSpan.textContent = subText;
      left.appendChild(subSpan);
    }

    const right = document.createElement("span");
    right.className = "shrink-0 font-label-md text-label-md text-primary";
    right.textContent = rightText;

    header.append(left, right);

    const track = document.createElement("div");
    track.className =
      "w-full h-2.5 bg-surface-container-lowest rounded-full overflow-hidden border border-outline-variant";
    const bar = document.createElement("div");
    bar.className = "h-full bg-primary-container rounded-full benchmark-bar";
    bar.style.width = `${Math.max(0, Math.min(100, widthPct))}%`;
    track.appendChild(bar);

    wrap.append(header, track);
    return wrap;
  }

  function createTagDeltaLink(item, isPositive) {
    const a = document.createElement("a");
    a.href = `../rating-predictor/rating-predictor.html?tag=${encodeURIComponent(item.tag)}`;
    a.className = isPositive
      ? "inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-primary-container/15 border border-primary/30 hover:border-primary font-label-lg text-label-lg text-primary transition-colors"
      : "inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-secondary-container/20 border border-secondary/30 hover:border-secondary font-label-lg text-label-lg text-secondary transition-colors";

    const deltaSpan = document.createElement("span");
    const sign = item.delta_pp >= 0 ? "+" : "";
    deltaSpan.textContent = `${sign}${item.delta_pp.toFixed(1)} pp`;

    const nameSpan = document.createElement("span");
    nameSpan.className = "text-on-surface";
    nameSpan.textContent = item.tag;

    const metaSpan = document.createElement("span");
    metaSpan.className = "font-body-sm text-body-sm text-on-surface-variant";
    metaSpan.textContent = `(${item.avg_rating_percent.toFixed(1)}% · ${item.games})`;

    a.append(deltaSpan, nameSpan, metaSpan);
    return a;
  }

  function animateBars() {
    const bars = document.querySelectorAll(".benchmark-bar");
    bars.forEach((bar) => {
      const targetWidth = bar.style.width;
      bar.style.width = "0%";
      requestAnimationFrame(() => {
        setTimeout(() => {
          bar.style.width = targetWidth;
        }, 80);
      });
    });
  }

  try {
    const data = await apiGet("/insights");

    // Subtitle
    const subtitleEl = document.getElementById("insights-subtitle");
    if (subtitleEl && data.dataset) {
      subtitleEl.textContent = `Benchmarks computed from the ${Number(
        data.dataset.games
      ).toLocaleString()}-game SteamSpy dataset used to train the models.`;
    }

    // KPIs
    const kpis = data.kpis || {};
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setText("kpi-games", Number(data.dataset.games).toLocaleString());
    setText("kpi-median-price", formatPrice(kpis.median_price_paid));
    setText("kpi-median-rating", `${Number(kpis.median_rating_percent).toFixed(1)}%`);
    setText("kpi-free-share", `${Number(kpis.free_share_percent).toFixed(1)}%`);
    setText("kpi-common-tier", kpis.most_common_tier || "—");

    // Price tier distribution
    const priceTierBars = document.getElementById("price-tier-bars");
    if (priceTierBars) {
      priceTierBars.replaceChildren();
      (data.price_tiers || []).forEach((tier) => {
        const rightText = `${tier.count.toLocaleString()} (${tier.share_percent.toFixed(1)}%)`;
        priceTierBars.appendChild(
          createBarRow(tier.label, rightText, tier.share_percent, tier.range)
        );
      });
    }

    // Avg rating per paid tier
    const ratingByTierEl = document.getElementById("rating-by-tier-list");
    if (ratingByTierEl) {
      ratingByTierEl.replaceChildren();
      (data.rating_by_tier || []).forEach((item) => {
        const card = document.createElement("div");
        card.className =
          "bg-surface-container-lowest border border-outline-variant rounded-lg p-3 text-center space-y-1";
        const label = document.createElement("p");
        label.className = "font-body-sm text-body-sm text-on-surface-variant";
        label.textContent = item.label;
        const val = document.createElement("p");
        val.className = "font-label-lg text-label-lg text-primary";
        val.textContent =
          typeof item.avg_rating_percent === "number"
            ? `${item.avg_rating_percent.toFixed(1)}%`
            : "—";
        card.append(label, val);
        ratingByTierEl.appendChild(card);
      });
    }

    // Rating distribution
    const ratingDistBars = document.getElementById("rating-dist-bars");
    if (ratingDistBars) {
      ratingDistBars.replaceChildren();
      (data.rating_distribution || []).forEach((bucket) => {
        const rightText = `${bucket.count.toLocaleString()} (${bucket.share_percent.toFixed(1)}%)`;
        ratingDistBars.appendChild(
          createBarRow(bucket.label, rightText, bucket.share_percent)
        );
      });
    }

    // Tag deltas
    const bestEl = document.getElementById("tag-deltas-best");
    const worstEl = document.getElementById("tag-deltas-worst");
    if (bestEl) {
      bestEl.replaceChildren();
      ((data.tag_rating_deltas && data.tag_rating_deltas.best) || []).forEach((item) => {
        bestEl.appendChild(createTagDeltaLink(item, true));
      });
    }
    if (worstEl) {
      worstEl.replaceChildren();
      ((data.tag_rating_deltas && data.tag_rating_deltas.worst) || []).forEach((item) => {
        worstEl.appendChild(createTagDeltaLink(item, false));
      });
    }

    // Most common tags (top 10)
    const topTagsEl = document.getElementById("top-tags-list");
    if (topTagsEl) {
      topTagsEl.replaceChildren();
      (data.top_tags || []).forEach((item) => {
        const row = document.createElement("div");
        row.className = "py-3 flex items-center justify-between gap-4";

        const left = document.createElement("a");
        left.href = `../rating-predictor/rating-predictor.html?tag=${encodeURIComponent(item.tag)}`;
        left.className = "font-body-md text-body-md text-on-surface hover:text-primary transition-colors";
        left.textContent = item.tag;

        const right = document.createElement("div");
        right.className = "flex items-center gap-4 font-body-sm text-body-sm text-on-surface-variant shrink-0";
        const gamesSpan = document.createElement("span");
        gamesSpan.textContent = `${item.games.toLocaleString()} games`;
        const ratingSpan = document.createElement("span");
        ratingSpan.className = "text-primary font-medium";
        ratingSpan.textContent =
          typeof item.avg_rating_percent === "number"
            ? `${item.avg_rating_percent.toFixed(1)}%`
            : "—";
        const priceSpan = document.createElement("span");
        priceSpan.textContent =
          typeof item.median_price_paid === "number"
            ? formatPrice(item.median_price_paid)
            : "—";

        right.append(gamesSpan, ratingSpan, priceSpan);
        row.append(left, right);
        topTagsEl.appendChild(row);
      });
    }

    // Top developers (top 8)
    const topDevsEl = document.getElementById("top-developers-list");
    if (topDevsEl) {
      topDevsEl.replaceChildren();
      (data.top_developers || []).forEach((item) => {
        const row = document.createElement("div");
        row.className = "py-3 flex items-center justify-between gap-4";

        const nameEl = document.createElement("span");
        nameEl.className = "font-body-md text-body-md text-on-surface truncate";
        nameEl.textContent = item.developer;

        const right = document.createElement("div");
        right.className = "flex items-center gap-4 font-body-sm text-body-sm text-on-surface-variant shrink-0";
        const gamesSpan = document.createElement("span");
        gamesSpan.textContent = `${item.games} games`;
        const ratingSpan = document.createElement("span");
        ratingSpan.className = "text-primary font-medium";
        ratingSpan.textContent =
          typeof item.avg_rating_percent === "number"
            ? `${item.avg_rating_percent.toFixed(1)}%`
            : "—";

        right.append(gamesSpan, ratingSpan);
        row.append(nameEl, right);
        topDevsEl.appendChild(row);
      });
    }

    if (loadingEl) loadingEl.classList.add("hidden");
    if (contentEl) contentEl.classList.remove("hidden");
    animateBars();
  } catch (err) {
    if (loadingEl) loadingEl.classList.add("hidden");
    if (errorEl) errorEl.classList.remove("hidden");
    if (errorMsgEl) {
      errorMsgEl.textContent =
        err && err.message ? err.message : "Could not reach /insights on the backend API.";
    }
  }
});
