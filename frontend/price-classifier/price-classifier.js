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

// Price Classifier Logic & Backend API Integration
document.addEventListener("DOMContentLoaded", () => {
  const gameNameInput = document.getElementById("game-name");
  const developerInput = document.getElementById("developer");
  const publisherInput = document.getElementById("publisher");
  const tagsContainer = document.getElementById("tags-container");
  const tagInput = document.getElementById("tag-input");
  const tagOptions = document.getElementById("tag-options");
  const autocompleteList = document.getElementById("autocomplete-list");
  const form = document.getElementById("classifier-form");
  const submitBtn = document.getElementById("classify-submit-btn");
  const errorEl = document.getElementById("form-error");
  const statusEl = document.getElementById("form-status");
  const resultPanel = document.getElementById("result-panel");
  const resultGameLabel = document.getElementById("result-game-label");
  const resultPriceDisplay = document.getElementById("result-price-display");
  const resultTierDisplay = document.getElementById("result-tier-display");
  const resultBadge = document.getElementById("result-badge");
  const resultProbabilities = document.getElementById("result-probabilities");
  const resultExplanation = document.getElementById("result-explanation");
  const fullReportLink = document.getElementById("view-full-report-link");

  let searchDebounce = null;
  let searchSeq = 0;

  function showError(msg) {
    if (!errorEl) return;
    errorEl.textContent = msg;
    errorEl.classList.remove("hidden");
  }

  function clearMessages() {
    if (errorEl) {
      errorEl.textContent = "";
      errorEl.classList.add("hidden");
    }
    if (statusEl) {
      statusEl.textContent = "";
      statusEl.classList.add("hidden");
    }
  }

  function clearTagChips() {
    tagsContainer.querySelectorAll(".tag-chip").forEach((chip) => chip.remove());
  }

  function addTagChip(tagText) {
    const clean = tagText.trim();
    if (!clean) return;
    const existing = Array.from(tagsContainer.querySelectorAll(".tag-chip")).some(
      (c) => (c.dataset.tag || c.textContent.replace("×", "").trim()).toLowerCase() === clean.toLowerCase()
    );
    if (existing) return;

    // Build the chip with DOM APIs so user-typed text can never be parsed as HTML
    const chip = document.createElement("span");
    chip.className = "tag-chip inline-flex items-center gap-1.5 bg-surface-container-high text-primary font-label-md text-label-md px-2.5 py-1 rounded";
    chip.dataset.tag = clean;
    chip.append(document.createTextNode(clean + " "));
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-tag text-on-surface-variant hover:text-on-surface focus:outline-none";
    removeBtn.setAttribute("aria-label", `Remove ${clean}`);
    removeBtn.textContent = "×";
    chip.appendChild(removeBtn);
    tagsContainer.insertBefore(chip, tagInput);
  }

  function getTags() {
    return Array.from(tagsContainer.querySelectorAll(".tag-chip")).map(
      (c) => c.dataset.tag || c.textContent.replace("×", "").trim()
    );
  }

  function populateFromGame(game) {
    gameNameInput.value = game.name || "";
    developerInput.value = game.developer || "";
    publisherInput.value = game.publisher || "";
    clearTagChips();
    (game.tags || []).forEach(addTagChip);
    tagInput.value = "";
  }

  function hideAutocomplete() {
    autocompleteList.classList.add("hidden");
    autocompleteList.replaceChildren();
  }

  function renderAutocomplete(results) {
    autocompleteList.replaceChildren();
    if (!results || results.length === 0) {
      autocompleteList.classList.add("hidden");
      return;
    }

    results.forEach((game) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "w-full text-left px-3.5 py-2 font-body-md text-body-md text-on-surface hover:bg-surface-container-high flex justify-between items-center gap-3";

      const left = document.createElement("div");
      left.className = "min-w-0";
      const nameSpan = document.createElement("span");
      nameSpan.className = "block truncate text-on-surface";
      nameSpan.textContent = game.name;
      const devSpan = document.createElement("span");
      devSpan.className = "block truncate font-body-sm text-body-sm text-on-surface-variant";
      devSpan.textContent = game.developer || "Unknown";
      left.append(nameSpan, devSpan);

      const priceSpan = document.createElement("span");
      priceSpan.className = "shrink-0 font-body-sm text-body-sm text-on-surface-variant";
      priceSpan.textContent = formatPrice(game.price);

      btn.append(left, priceSpan);
      btn.addEventListener("click", () => {
        populateFromGame(game);
        hideAutocomplete();
      });
      autocompleteList.appendChild(btn);
    });

    autocompleteList.classList.remove("hidden");
  }

  tagsContainer.addEventListener("click", (e) => {
    if (e.target.classList.contains("remove-tag")) {
      const chip = e.target.closest(".tag-chip");
      if (chip) chip.remove();
    }
  });

  tagInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addTagChip(tagInput.value);
      tagInput.value = "";
      tagOptions.replaceChildren();
    }
  });

  // Tag suggestions from the dataset (native datalist, max 5 closest matches)
  let knownTags = [];
  apiGet("/tags")
    .then((data) => {
      knownTags = data.tags || [];
    })
    .catch(() => {}); // suggestions are optional

  function updateTagOptions() {
    const q = tagInput.value.trim().toLowerCase();
    tagOptions.replaceChildren();
    if (!q) return;
    // Tags starting with the text first, then tags containing it (both keep most-common-first order)
    const starts = knownTags.filter((t) => t.toLowerCase().startsWith(q));
    const contains = knownTags.filter((t) => !t.toLowerCase().startsWith(q) && t.toLowerCase().includes(q));
    starts.concat(contains).slice(0, 5).forEach((tag) => {
      const opt = document.createElement("option");
      opt.value = tag;
      tagOptions.appendChild(opt);
    });
  }

  tagInput.addEventListener("input", (e) => {
    // Picking a suggestion adds it as a chip right away
    if (!e.inputType || e.inputType === "insertReplacementText") {
      const match = knownTags.find((t) => t.toLowerCase() === tagInput.value.trim().toLowerCase());
      if (match) {
        addTagChip(match);
        tagInput.value = "";
        tagOptions.replaceChildren();
        return;
      }
    }
    updateTagOptions();
  });

  gameNameInput.addEventListener("input", (e) => {
    const q = e.target.value.trim();
    clearTimeout(searchDebounce);
    if (q.length < 2) {
      hideAutocomplete();
      return;
    }
    const seq = ++searchSeq;
    searchDebounce = setTimeout(async () => {
      try {
        const data = await apiGet(`/games/search?q=${encodeURIComponent(q)}&limit=8`);
        if (seq === searchSeq) {
          renderAutocomplete(data.results || []);
        }
      } catch {
        if (seq === searchSeq) {
          hideAutocomplete();
        }
      }
    }, 200);
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#game-name") && !e.target.closest("#autocomplete-list")) {
      hideAutocomplete();
    }
  });

  function renderProbabilities(probabilities, predictedTier) {
    if (!resultProbabilities) return;
    resultProbabilities.replaceChildren();
    const order = ["Cheap ($0-15)", "Mid ($20)", "Premium ($30+)"];
    const entries = order
      .filter((k) => probabilities && Object.prototype.hasOwnProperty.call(probabilities, k))
      .map((k) => [k, probabilities[k]]);

    entries.forEach(([tier, prob]) => {
      const pct = Math.round(Number(prob) * 1000) / 10;
      const isTop = tier === predictedTier;

      const row = document.createElement("div");
      row.className = "space-y-1";

      const header = document.createElement("div");
      header.className = "flex justify-between items-center font-body-sm text-body-sm";
      const label = document.createElement("span");
      label.className = isTop ? "text-primary font-medium" : "text-on-surface-variant";
      label.textContent = tier;
      const pctEl = document.createElement("span");
      pctEl.className = isTop ? "text-primary font-medium" : "text-on-surface-variant";
      pctEl.textContent = `${pct.toFixed(1)}%`;
      header.append(label, pctEl);

      const track = document.createElement("div");
      track.className = "w-full h-2 rounded-full bg-surface-container-highest overflow-hidden";
      const bar = document.createElement("div");
      bar.className = isTop
        ? "h-full rounded-full bg-primary transition-all duration-300"
        : "h-full rounded-full bg-outline transition-all duration-300";
      bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      track.appendChild(bar);

      row.append(header, track);
      resultProbabilities.appendChild(row);
    });
  }

  async function runClassification() {
    clearMessages();
    hideAutocomplete();

    if (tagInput.value.trim()) {
      addTagChip(tagInput.value);
      tagInput.value = "";
    }

    const cleanName = gameNameInput.value.trim();
    const cleanDev = developerInput.value.trim() || "Unknown";
    const cleanPub = publisherInput.value.trim() || cleanDev;
    const tags = getTags();

    if (tags.length === 0) {
      showError("Please add at least one Steam tag before classifying.");
      tagInput.focus();
      return;
    }

    const originalLabel = submitBtn ? submitBtn.textContent : "Check Price Tier";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Classifying…";
    }

    const coldStartTimer = setTimeout(() => {
      if (statusEl) {
        statusEl.textContent = COLD_START_MSG;
        statusEl.classList.remove("hidden");
      }
    }, 3000);

    try {
      const res = await apiPost("/predict", {
        name: cleanName,
        developer: cleanDev,
        publisher: cleanPub,
        tags,
      });

      const predictedTier = res.price.predicted_price_tier;
      const probs = res.price.probabilities || {};
      const topProb = probs[predictedTier];
      const topPctText =
        typeof topProb === "number" ? `${(topProb * 100).toFixed(1)}% probability` : "";

      resultGameLabel.textContent = `${cleanName || "Untitled Game"} — ${cleanDev} / ${cleanPub}`;
      resultPriceDisplay.textContent = predictedTier;
      resultTierDisplay.textContent = topPctText;
      resultBadge.className =
        "rounded-md px-3 py-1 font-label-md text-label-md bg-primary-container/15 text-primary";
      resultBadge.textContent = "Model prediction";

      renderProbabilities(probs, predictedTier);

      if (res.dataset_match) {
        resultExplanation.textContent = `Actual Steam price: ${formatPrice(res.dataset_match.price)} (dataset)`;
      } else {
        resultExplanation.textContent = "Predicted from tags, developer and publisher.";
      }

      resultPanel.classList.remove("hidden");

      const payload = {
        input: {
          name: cleanName || "Untitled Game",
          developer: cleanDev,
          publisher: cleanPub,
          tags,
        },
        result: res,
        source: "price-classifier",
        savedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch (err) {
        console.warn("Could not save prediction:", err);
      }
      if (fullReportLink) {
        fullReportLink.href = "../results/results.html?source=classifier";
      }
    } catch (err) {
      showError(err && err.message ? err.message : "Could not reach the prediction API.");
    } finally {
      clearTimeout(coldStartTimer);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
      }
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    runClassification();
  });

  document.querySelectorAll(".example-chip").forEach((chip) => {
    chip.addEventListener("click", async () => {
      clearMessages();
      const targetName = chip.dataset.game || "";
      if (!targetName) return;
      try {
        const data = await apiGet(`/games/search?q=${encodeURIComponent(targetName)}&limit=5`);
        const list = data.results || [];
        const match =
          list.find((g) => g.name.toLowerCase() === targetName.toLowerCase()) || list[0];
        if (!match) {
          showError(`Could not find "${targetName}" in the dataset.`);
          return;
        }
        populateFromGame(match);
        await runClassification();
      } catch (err) {
        showError(err && err.message ? err.message : "Could not load example game.");
      }
    });
  });
});
