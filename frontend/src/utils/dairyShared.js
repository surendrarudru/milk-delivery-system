export const PROD_API_URL = 'https://' + 'milk-delivery-api-bn26' + '.onrender.com'

export function getApiUrl() {
  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    return 'http://localhost:8000'
  }
  return PROD_API_URL
}

export const API_URL = getApiUrl()

export const TELUGU_MONTHS = [
  'జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్',
  'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'
]

export const TELUGU_DAYS = ['ఆది', 'సోమ', 'మంగళ', 'బుధ', 'గురు', 'శుక్ర', 'శని']

export function formatINR(val) {
  return `₹${Number(val || 0).toFixed(2)}`
}

export const safeStorage = {
  get(key, fallback = null) {
    try {
      const v = window.localStorage.getItem(key)
      return v !== null ? v : fallback
    } catch {
      return fallback
    }
  },
  set(key, val) {
    try {
      window.localStorage.setItem(key, val)
    } catch {
      // Ignore storage quota / private mode errors
    }
  },
  remove(key) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore
    }
  }
}

export function openWhatsAppMessage(phone, message) {
  const digits = String(phone || "").replace(/\D/g, "");
  const clean = digits.length === 10 ? "91" + digits : digits;
  if (!clean) return false;
  const url = `https://wa.me{clean}?text=${encodeURIComponent(message || "")}`;
  const win = window.open(url, "_blank", "noopener,noreferrer");
  return Boolean(win);
}
export function installAuthFetchInterceptor(onUnauthorized) {
  if (window.__milkAuthFetchInstalled) return;
  window.__milkAuthFetchInstalled = true;
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const urlStr = typeof input === "string" ? input : (input && input.url) || "";
    const apiBase = getApiBaseUrl();
    if (urlStr.startsWith(apiBase) || urlStr.includes("onrender.com")) {
      const token = localStorage.getItem("admin_token") || localStorage.getItem("milk_admin_token") || "";
      const headers = new Headers(init.headers || (typeof input !== "string" && input.headers) || {});
      if (token && !headers.has("X-Admin-Token")) {
        headers.set("X-Admin-Token", token);
      }
      init = { ...init, headers };
    }
    const res = await origFetch(input, init);
    if (res.status === 401 && typeof onUnauthorized === "function") {
      onUnauthorized();
    }
    return res;
  };
}
