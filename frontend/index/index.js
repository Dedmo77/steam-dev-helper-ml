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

// Home Page Interactive Enhancements & Dataset Snapshot
document.addEventListener("DOMContentLoaded", () => {
  const counters = document.querySelectorAll(".stat-counter");
  counters.forEach((counter) => {
    const target = parseInt(counter.dataset.target, 10);
    const suffix = counter.dataset.suffix || "";
    if (isNaN(target)) return;

    const duration = 900;
    const startTime = performance.now();

    function updateCounter(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(eased * target);
      counter.textContent = current.toLocaleString() + suffix;
      if (progress < 1) {
        requestAnimationFrame(updateCounter);
      }
    }
    requestAnimationFrame(updateCounter);
  });

  // Load dataset snapshot from /insights; leave "—" on failure
  apiGet("/insights")
    .then((data) => {
      const kpis = (data && data.kpis) || {};
      const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el && val) el.textContent = val;
      };
      if (typeof kpis.median_price_paid === "number") {
        setText("snap-median-price", formatPrice(kpis.median_price_paid));
      }
      if (typeof kpis.median_rating_percent === "number") {
        setText("snap-median-rating", `${kpis.median_rating_percent.toFixed(1)}%`);
      }
      if (typeof kpis.free_share_percent === "number") {
        setText("snap-free-share", `${kpis.free_share_percent.toFixed(1)}%`);
      }
      if (kpis.most_common_tier) {
        setText("snap-common-tier", kpis.most_common_tier);
      }
    })
    .catch(() => {
      // Leave "—" placeholders when backend is unreachable
    });
});
