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
  const clean = sanitizePhone(phone);
  if (!clean) return false;
  const waHost = "https://wa.me/";
  const url = waHost + clean + "?text=" + encodeURIComponent(message || "");
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}