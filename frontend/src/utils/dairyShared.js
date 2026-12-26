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

export const TELUGU_DAYS = ['\u0C06\u0C26\u0C3F', '\u0C38\u0C4B\u0C2E', '\u0C2E\u0C02\u0C17\u0C33', '\u0C2C\u0C41\u0C27', '\u0C17\u0C41\u0C30\u0C41', '\u0C36\u0C41\u0C15\u0C4D\u0C30', '\u0C36\u0C28\u0C3F']

export function formatINR(val) { return `\u20B9${Number(val || 0).toFixed(2)}` }` }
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
  const url = `https://wa.me/${clean}?text=${encodeURIComponent(message || "")}`;
  const win = window.open(url, "_blank", "noopener,noreferrer");
  return Boolean(win);
}

export function getApiBaseUrl() {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1" || host.startsWith("192.168.")) {
    return `http://${host}:8000`;
  }
  return PROD_API_URL;
}

if (typeof window !== 'undefined' && !window.__mmFetchPatched) {
  window.__mmFetchPatched = true;
  const _origFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : (input?.url || '');
    if (url.startsWith(API_URL) || url.includes('onrender.com') || url.includes(':8000')) {
      let token = '';
      try { token = JSON.parse(window.localStorage.getItem('mm_admin_auth') || '{}')?.token || ''; } catch {}
      const headers = new Headers(init.headers || (typeof input !== 'string' ? input.headers : undefined) || {});
      if (token && !headers.has('X-Admin-Token')) headers.set('X-Admin-Token', token);
      init = { ...init, headers };
    }
    return _origFetch(input, init);
  };
}

