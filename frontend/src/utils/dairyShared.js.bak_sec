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

export function openWhatsAppMessage(mobile, text) {
  const digits = String(mobile || '').replace(/\D/g, '')
  if (digits.length < 10) return false
  const phone91 = '91' + digits.slice(-10)
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  if (isMobile) {
    window.open('https://whatsapp.com' + phone91 + '&text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer')
  } else {
    window.location.href = 'whatsapp://send?phone=' + phone91 + '&text=' + encodeURIComponent(text)
  }
  return true
}