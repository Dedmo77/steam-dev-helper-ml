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

// Rating Predictor Form & Backend API Integration
document.addEventListener("DOMContentLoaded", () => {
  const tagsContainer = document.getElementById("tags-container");
  const tagInput = document.getElementById("tag-input");
  const tagOptions = document.getElementById("tag-options");
  const predictorForm = document.getElementById("predictor-form");
  const errorEl = document.getElementById("form-error");
  const statusEl = document.getElementById("form-status");
  const submitBtn = document.getElementById("predict-submit-btn");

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

  // Support pre-populating a tag via URL query param (e.g., from Market Insights)
  const params = new URLSearchParams(window.location.search);
  const queryTag = params.get("tag");
  if (queryTag) {
    addTagChip(queryTag);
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

  predictorForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearMessages();

    if (tagInput.value.trim()) {
      addTagChip(tagInput.value);
      tagInput.value = "";
    }

    const name = document.getElementById("game-name").value.trim();
    const developer = document.getElementById("developer").value.trim() || "Unknown";
    const publisher = document.getElementById("publisher").value.trim() || developer;
    const tags = Array.from(tagsContainer.querySelectorAll(".tag-chip")).map(
      (c) => c.dataset.tag || c.textContent.replace("×", "").trim()
    );

    if (tags.length === 0) {
      showError("Please add at least one Steam tag before predicting.");
      tagInput.focus();
      return;
    }

    const originalLabel = submitBtn ? submitBtn.textContent : "Predict Rating";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Predicting…";
    }

    const coldStartTimer = setTimeout(() => {
      if (statusEl) {
        statusEl.textContent = COLD_START_MSG;
        statusEl.classList.remove("hidden");
      }
    }, 3000);

    try {
      const response = await apiPost("/predict", {
        name,
        developer,
        publisher,
        tags,
      });

      const payload = {
        input: {
          name: name || "Untitled Game",
          developer,
          publisher,
          tags,
        },
        result: response,
        source: "rating-predictor",
        savedAt: new Date().toISOString(),
      };

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch (err) {
        console.warn("Could not save prediction:", err);
      }

      window.location.href = "../results/results.html";
    } catch (err) {
      showError(err && err.message ? err.message : "Could not reach the prediction API.");
    } finally {
      clearTimeout(coldStartTimer);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
      }
    }
  });
});
