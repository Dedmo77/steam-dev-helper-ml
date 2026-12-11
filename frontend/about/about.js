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

// About Page Interactive Feature Pills
document.addEventListener("DOMContentLoaded", () => {
  const pills = document.querySelectorAll(".feature-pill");
  const detailBox = document.getElementById("feature-pill-detail");

  const activeClasses = ["border-primary", "text-primary"];
  const idleClasses = ["border-outline-variant", "text-on-surface-variant"];

  function setActive(pill, isActive) {
    pill.classList.remove(...(isActive ? idleClasses : activeClasses));
    pill.classList.add(...(isActive ? activeClasses : idleClasses));
    pill.setAttribute("aria-pressed", String(isActive));
  }

  pills.forEach((pill) => {
    pill.setAttribute("aria-pressed", "false");
    pill.addEventListener("click", () => {
      pills.forEach((p) => setActive(p, p === pill));
      if (detailBox) {
        detailBox.textContent = pill.dataset.desc;
        detailBox.classList.remove("hidden");
      }
    });
  });
});
