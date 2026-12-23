import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// fattore di scala della pagina virtual: le misure sono in rem e il font
// base di <html> scende sotto i 1920px (vedi .virtual-root in globals.css).
// Moltiplica per questo i px scritti in JS pensati a 1920.
export function remScale(): number {
  if (typeof window === 'undefined') return 1
  return parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
}

// API URLs per Virtual: l'host del backend è scritto solo qui
const PGVIRTUAL_HOST = 'https://api-btprod.pgvirtual.eu'

export const API_URLS = {
  PGVIRTUAL: PGVIRTUAL_HOST,
  CASHIER_INIT: `${PGVIRTUAL_HOST}/api/init/cashier`,
  BASE:
    process.env.NEXT_PUBLIC_BASE_API_URL ||
    'https://retail.virtualsport.shop/proxy',
} as const

// Backwards compatibility
export const BASE_API_URL = API_URLS.BASE
export const CASHIER_API_URL = API_URLS.CASHIER_INIT
export const PGVIRTUAL_API_URL = API_URLS.PGVIRTUAL

// Calcio: stesso feed della cassa (init/next cashier/soccer su demo PGVirtual).
// Unica fonte di verità in retail-lib: ri-esportiamo per non duplicare logica.
export {
  fetchSoccerInit,
  fetchSoccerNext,
  withDerivedDoppiaChance,
  SOCCER_ROUNDS_TO_SHOW,
} from '@/retail-lib/utils'

// Operatore dalla URL (?operator= o ?partner=), come nel retail. Senza
// parametro si mantiene il default storico della singola chiamata: con un
// init_code di un altro operatore il backend risponde 500/401.
export function getOperatorFromUrl(fallback: string): string {
  if (typeof window === 'undefined') return fallback
  const params = new URLSearchParams(window.location.search)
  return params.get('operator') || params.get('partner') || fallback
}

// Helper per chiamate API PGVirtual per Virtual
export function createPGVirtualAPICall(
  endpoint: string,
  initCode: string,
  options?: RequestInit,
) {
  return fetch(`${PGVIRTUAL_API_URL}${endpoint}`, {
    ...options,
    headers: {
      accept: 'application/json',
      'accept-language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
      authorization: `Bearer ${initCode}`,
      operator: getOperatorFromUrl('bingoal'),
      ...options?.headers,
    },
    mode: 'cors',
    credentials: 'include',
  })
}

/**
 * Simbolo della valuta dell'operatore (cashier_init intl.currency), così a
 * video si vede sempre la valuta con cui vengono registrati i ticket (es.
 * EUR -> €, COP -> $, GBP -> £). Il simbolo testuale del dizionario
 * (dict.misc.currency.symbol) si usa solo se il codice valuta manca o non è
 * riconosciuto.
 */
export function getCurrencySymbolFromCashier(cashierData: any): string {
  const code = String(cashierData?.intl?.currency ?? '')
    .trim()
    .toUpperCase()
  if (code) {
    try {
      const symbol = new Intl.NumberFormat('en', {
        style: 'currency',
        currency: code,
        currencyDisplay: 'narrowSymbol',
      })
        .formatToParts(0)
        .find((part) => part.type === 'currency')?.value
      if (symbol) return symbol
    } catch {
      /* codice valuta non valido */
    }
  }
  return cashierData?.dict?.misc?.currency?.symbol || code || '€'
}

// Helper per l'inizializzazione cashier
// Oltre questo tempo la chiamata viene interrotta e ritentata: senza limite
// una risposta bloccata lasciava la pagina sullo spinner indefinitamente
const CASHIER_INIT_TIMEOUT_MS = 10 * 1000

export async function fetchCashierInit(initCode: string): Promise<any> {
  const controller = new AbortController()
  const timeoutId = setTimeout(
    () => controller.abort(),
    CASHIER_INIT_TIMEOUT_MS,
  )
  try {
    return await requestCashierInit(initCode, controller.signal)
  } finally {
    clearTimeout(timeoutId)
  }
}

async function requestCashierInit(
  initCode: string,
  signal: AbortSignal,
): Promise<any> {
  const response = await fetch(API_URLS.CASHIER_INIT, {
    signal,
    method: 'POST',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${initCode}`,
      operator: getOperatorFromUrl('bingoal'),
    },
    mode: 'cors',
    credentials: 'include',
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    console.error('Cashier API error:', response.status, errorData)
    throw new Error(`Cashier API error: ${response.status}`)
  }

  return response.json()
}

export function getTimeDistanceFromNow(targetTime: Date) {
  const diff = targetTime.getTime() - Date.now()

  if (diff < 0) {
    return '00:00'
  }

  const minutes = Math.floor(diff / 1000 / 60)
    .toString()
    .padStart(2, '0')
  const seconds = Math.floor((diff / 1000) % 60)
    .toString()
    .padStart(2, '0')

  return `${minutes}:${seconds}`
}

// Colori delle pettorine per cani e cavalli
export function getRacerColors(
  racerNumber: number,
  discipline: 'DOGS' | 'DOGS8' | 'HORSES',
) {
  if (discipline === 'HORSES') {
    switch (racerNumber) {
      case 1:
        return {
          bg: '#FF0000',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#FF0000', color: '#FFFFFF' },
        }
      case 2:
        return {
          bg: '#FFFFFF',
          text: '#000000',
          border: '1px solid #000000',
          style: {
            backgroundColor: '#FFFFFF',
            color: '#000000',
            border: '1px solid #000000',
          },
        }
      case 3:
        return {
          bg: '#0000FF',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#0000FF', color: '#FFFFFF' },
        }
      case 4:
        return {
          bg: '#F7F128',
          text: '#000000',
          border: '',
          style: { backgroundColor: '#F7F128', color: '#000000' },
        }
      case 5:
        return {
          bg: '#077448',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#077448', color: '#FFFFFF' },
        }
      case 6:
        return {
          bg: '#363132',
          text: '#FFFF00',
          border: '',
          style: { backgroundColor: '#363132', color: '#FFFF00' },
        }
      default:
        return {
          bg: '#CCCCCC',
          text: '#000000',
          border: '1px solid #CCCCCC',
          style: {
            backgroundColor: '#CCCCCC',
            color: '#000000',
            border: '1px solid #CCCCCC',
          },
        }
    }
  } else if (discipline === 'DOGS') {
    switch (racerNumber) {
      case 1:
        return {
          bg: '#FF0000',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#FF0000', color: '#FFFFFF' },
        }
      case 2:
        return {
          bg: '#0000FF',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#0000FF', color: '#FFFFFF' },
        }
      case 3:
        return {
          bg: '#FFFFFF',
          text: '#000000',
          border: '1px solid #000000',
          style: {
            backgroundColor: '#FFFFFF',
            color: '#000000',
            border: '1px solid #000000',
          },
        }
      case 4:
        return {
          bg: '#000000',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#000000', color: '#FFFFFF' },
        }
      case 5:
        return {
          bg: '#FFBB00',
          text: '#000000',
          border: '',
          style: { backgroundColor: '#FFBB00', color: '#000000' },
        }
      case 6:
        return {
          bg: '#FFFFFF',
          text: '#FF0000',
          border: '1px solid #000000',
          style: {
            background:
              'linear-gradient(0deg, rgba(255,255,255,1) 0%, rgba(255,255,255,1) 8.333333333%, rgba(0,0,0,1) 8.333333334%, rgba(0,0,0,1) 25.000000001%, rgba(255,255,255,1) 25.000000002%, rgba(255,255,255,1) 41.666666669%, rgba(0,0,0,1) 41.66666667%, rgba(0,0,0,1) 58.333333337%, rgba(255,255,255,1) 58.333333338%, rgba(255,255,255,1) 75.000000005%, rgba(0,0,0,1) 75.000000006%, rgba(0,0,0,1) 91.666666673%, rgba(255,255,255,1) 91.666666674%, rgba(255,255,255,1) 100%)',
            color: '#FF0000',
            border: '1px solid #000000',
            textShadow:
              '2px 0 0 #fff, -2px 0 0 #fff, 0 2px 0 #fff, 0 -2px 0 #fff, 1px 1px #fff, -1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff',
          },
        }
      default:
        return {
          bg: '#CCCCCC',
          text: '#000000',
          border: '1px solid #CCCCCC',
          style: {
            backgroundColor: '#CCCCCC',
            color: '#000000',
            border: '1px solid #CCCCCC',
          },
        }
    }
  } else if (discipline === 'DOGS8') {
    switch (racerNumber) {
      case 1:
        return {
          bg: '#FF0000',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#FF0000', color: '#FFFFFF' },
        }
      case 2:
        return {
          bg: '#0000FF',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#0000FF', color: '#FFFFFF' },
        }
      case 3:
        return {
          bg: '#FFFFFF',
          text: '#000000',
          border: '1px solid #000000',
          style: {
            backgroundColor: '#FFFFFF',
            color: '#000000',
            border: '1px solid #000000',
          },
        }
      case 4:
        return {
          bg: '#287957',
          text: '#FFFFFF',
          border: '',
          style: { backgroundColor: '#287957', color: '#FFFFFF' },
        }
      case 5:
        return {
          bg: '#000000',
          text: '#FFBB00',
          border: '',
          style: { backgroundColor: '#000000', color: '#FFBB00' },
        }
      case 6:
        return {
          bg: '#FFBB00',
          text: '#000000',
          border: '',
          style: { backgroundColor: '#FFBB00', color: '#000000' },
        }
      case 7:
        return {
          bg: '#1D6647',
          text: '#000000',
          border: '1px solid #000000',
          style: {
            background:
              'linear-gradient(0deg, rgba(255,255,255,1) 0%, rgba(255,255,255,1) 8.333333333%, rgba(29,102,71,1) 8.333333334%, rgba(29,102,71,1) 25.000000001%, rgba(255,255,255,1) 25.000000002%, rgba(255,255,255,1) 41.666666669%, rgba(29,102,71,1) 41.66666667%, rgba(29,102,71,1) 58.333333337%, rgba(255,255,255,1) 58.333333338%, rgba(255,255,255,1) 75.000000005%, rgba(29,102,71,1) 75.000000006%, rgba(29,102,71,1) 91.666666673%, rgba(255,255,255,1) 91.666666674%, rgba(255,255,255,1) 100%)',
            color: '#000000',
            border: '1px solid #000000',
            textShadow:
              '2px 0 0 #fff, -2px 0 0 #fff, 0 2px 0 #fff, 0 -2px 0 #fff, 1px 1px #fff, -1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff',
          },
        }
      case 8:
        return {
          bg: '#000000',
          text: '#FF0000',
          border: '',
          style: { backgroundColor: '#000000', color: '#FF0000' },
        }
      default:
        return {
          bg: '#CCCCCC',
          text: '#000000',
          border: '1px solid #CCCCCC',
          style: {
            backgroundColor: '#CCCCCC',
            color: '#000000',
            border: '1px solid #CCCCCC',
          },
        }
    }
  }

  // Fallback per altre discipline
  return {
    bg: '#CCCCCC',
    text: '#000000',
    border: '1px solid #CCCCCC',
    style: {
      backgroundColor: '#CCCCCC',
      color: '#000000',
      border: '1px solid #CCCCCC',
    },
  }
}
