export const API_URL =
  import.meta.env.VITE_API_URL ||
  (typeof window !== "undefined" && window.location.hostname !== "localhost"
    ? "https://milk-delivery-api-bn26.onrender.com"
    : "http://127.0.0.1:8000");

export const TELUGU_MONTHS = [
  "జనవరి", "ఫిబ్రవరి", "మార్చి", "ఏప్రిల్", "మే", "జూన్",
  "జూలై", "ఆగస్టు", "సెప్టెంబర్", "అక్టోబర్", "నవంబర్", "డిసెంబర్"
];

export const safeStorage = {
  get(key, fallback = null) {
    try {
      const v = window.localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch {
      return fallback;
    }
  },
  set(key, val) {
    try {
      window.localStorage.setItem(key, String(val));
    } catch {}
  },
  remove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {}
  }
};

export function getTodayStr() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function getCurrentMonthStr() {
  return getTodayStr().slice(0, 7);
}

export function formatINR(val) {
  return "\u20B9" + Number(val || 0).toFixed(2);
}

export function formatLitres(val) {
  return Number(val || 0).toFixed(2) + " L";
}

export function sanitizePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return "91" + digits;
  if (digits.startsWith("0") && digits.length === 11) return "91" + digits.slice(1);
  return digits;
}

export function openWhatsAppMessage(phone, message) {
  const clean = sanitizePhone(phone);
  if (!clean) return false;
  const url = "https://wa.me/" + clean + "?text=" + encodeURIComponent(message || "");
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}