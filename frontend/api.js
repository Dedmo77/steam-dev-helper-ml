function _defaultApiBaseUrl() {
  const { protocol, hostname, pathname } = window.location;
  if (protocol === "file:") {
    return "http://127.0.0.1:8000";
  }
  const isLocalHost =
    hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  // FastAPI serves the frontend under /app/; any other local server (e.g. VS Code Live Server on :5500)
  // serves static files only and cannot handle API routes, so point it to the local FastAPI backend.
  if (isLocalHost && !pathname.startsWith("/app/")) {
    return "http://127.0.0.1:8000";
  }
  return "";
}

window.API_BASE_URL = window.API_BASE_URL ?? _defaultApiBaseUrl();

const STORAGE_KEY = "steamDevHelperPrediction";
const COLD_START_MSG =
  "Contacting the prediction server… the free server may take up to a minute to wake up.";
const API_TIMEOUT_MS = 70000;

async function _apiFetch(path, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(`${window.API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
    });
    const text = await res.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!res.ok) {
      const detail =
        (payload && (payload.detail || payload.message)) ||
        `Request failed (${res.status})`;
      throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
    }
    return payload;
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error("Request timed out while waiting for the prediction server.");
    }
    if (err instanceof TypeError && window.API_BASE_URL) {
      throw new Error(
        `Cannot reach the backend API at ${window.API_BASE_URL}. Make sure FastAPI is running (.venv/bin/uvicorn backend.main:app --reload).`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

function apiGet(path) {
  return _apiFetch(path, { method: "GET" });
}

function apiPost(path, body) {
  return _apiFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function steamRatingLabel(pct) {
  if (typeof pct !== "number" || Number.isNaN(pct)) return "Unrated";
  if (pct >= 95) return "Overwhelmingly Positive";
  if (pct >= 80) return "Very Positive";
  if (pct >= 70) return "Mostly Positive";
  if (pct >= 40) return "Mixed";
  if (pct >= 20) return "Mostly Negative";
  return "Negative";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPrice(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return "—";
  if (num <= 0) return "Free";
  return `$${num.toFixed(2)}`;
}
