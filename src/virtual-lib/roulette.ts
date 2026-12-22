// Regole della roulette condivise da ruota, tavolo, statistiche e schedina.
// Le caselle sono interi: 0..36 i numeri classici, 37 il doppio zero "00".
// Ordine del cilindro, colori, chiavi e quote sono quelli di game-roulette
// (src/Libraries/Pockets.php, Bets.php, Payout.php), porting del motore di
// pg-roulette, da cui viene anche la grafica (skin /mobile/).

import { useEffect, useState } from 'react'
import { LatecomerCounters, RouletteChannel, RouletteVariant } from './channels'
import { getOperatorFromUrl, PGVIRTUAL_API_URL } from './utils'

export const DOUBLE_ZERO = 37

const RED_NUMBERS = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
])

/** Ordine fisico delle caselle, in senso orario partendo dallo 0. */
export const WHEEL_ORDER: Record<RouletteVariant, number[]> = {
  european: [
    0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5,
    24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
  ],
  american: [
    0,
    28,
    9,
    26,
    30,
    11,
    7,
    20,
    32,
    17,
    5,
    22,
    34,
    15,
    3,
    24,
    36,
    13,
    1,
    DOUBLE_ZERO,
    27,
    10,
    25,
    29,
    12,
    8,
    19,
    31,
    18,
    6,
    21,
    33,
    16,
    4,
    23,
    35,
    14,
    2,
  ],
}

export type PocketColor = 'red' | 'black' | 'green'

export const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

export const isZero = (pocket: number) => pocket === 0 || pocket === DOUBLE_ZERO

export const colorOf = (pocket: number): PocketColor =>
  isZero(pocket) ? 'green' : RED_NUMBERS.has(pocket) ? 'red' : 'black'

export const labelOf = (pocket: number) =>
  pocket === DOUBLE_ZERO ? '00' : String(pocket)

export const pocketsOf = (variant: RouletteVariant) =>
  variant === 'american' ? [...range(0, 36), DOUBLE_ZERO] : range(0, 36)

// ------------------------------------------------------------------ puntate

export type BetMarket =
  | 'straight'
  | 'split'
  | 'street'
  | 'corner'
  | 'sixline'
  | 'dozen'
  | 'red'
  | 'black'
  | 'even'
  | 'odd'
  | 'low'
  | 'high'
  | 'low_red'
  | 'low_black'
  | 'high_red'
  | 'high_black'

/** Una puntata del tavolo, con market e selection nel formato di game-roulette. */
export type Bet = {
  /** chiave unica, es. "split:17-20", "dozen:2", "red" */
  key: string
  market: BetMarket
  selection: string
  /** caselle coperte: decidono vincita e quota */
  pockets: number[]
}

/** Numeri in ordine crescente separati da "-", con "00" in coda. */
const pocketsSelection = (pockets: number[]) =>
  [...pockets]
    .sort((a, b) => a - b)
    .map(labelOf)
    .join('-')

const NUMBERS = range(1, 36)
const SIMPLE_POCKETS: Partial<Record<BetMarket, number[]>> = {
  red: NUMBERS.filter((n) => colorOf(n) === 'red'),
  black: NUMBERS.filter((n) => colorOf(n) === 'black'),
  even: NUMBERS.filter((n) => n % 2 === 0),
  odd: NUMBERS.filter((n) => n % 2 === 1),
  low: range(1, 18),
  high: range(19, 36),
  low_red: range(1, 18).filter((n) => colorOf(n) === 'red'),
  low_black: range(1, 18).filter((n) => colorOf(n) === 'black'),
  high_red: range(19, 36).filter((n) => colorOf(n) === 'red'),
  high_black: range(19, 36).filter((n) => colorOf(n) === 'black'),
}

/** Pieno, cavallo, terzina, carré, sestina: la selezione sono i numeri coperti. */
export function insideBet(market: BetMarket, pockets: number[]): Bet {
  const selection = pocketsSelection(pockets)
  return { key: `${market}:${selection}`, market, selection, pockets }
}

export function dozenBet(index: 1 | 2 | 3): Bet {
  return {
    key: `dozen:${index}`,
    market: 'dozen',
    selection: String(index),
    pockets: range(12 * index - 11, 12 * index),
  }
}

/** Chances semplici e metà + colore: la selezione è uguale al market. */
export function simpleBet(market: BetMarket): Bet {
  return {
    key: market,
    market,
    selection: market,
    pockets: SIMPLE_POCKETS[market] ?? [],
  }
}

/** Puntata a partire dalla sua chiave ("split:17-20", "dozen:2", "red"). */
export function betFromKey(key: string): Bet | undefined {
  const [market, selection] = key.split(':') as [BetMarket, string?]
  if (market === 'dozen') {
    const index = Number(selection)
    return index === 1 || index === 2 || index === 3
      ? dozenBet(index)
      : undefined
  }
  if (selection !== undefined) {
    const pockets = selection
      .split('-')
      .map((label) => (label === '00' ? DOUBLE_ZERO : Number(label)))
    return pockets.every((p) => Number.isInteger(p))
      ? insideBet(market, pockets)
      : undefined
  }
  return SIMPLE_POCKETS[market] ? simpleBet(market) : undefined
}

/** Quota con la posta: 36 / caselle coperte, per difetto (pieno 36, rosso 2). */
export const oddsOf = (bet: Pick<Bet, 'pockets'>) =>
  Math.floor(36 / bet.pockets.length)

/**
 * Vincita potenziale come Payout.php: per ogni casella si sommano le vincite
 * delle puntate che la coprono e si prende la casella migliore.
 */
export function potentialWin(
  variant: RouletteVariant,
  bets: { bet: Bet; amount: number }[],
) {
  let best = 0
  for (const pocket of pocketsOf(variant)) {
    let win = 0
    for (const { bet, amount } of bets) {
      if (bet.pockets.includes(pocket)) win += amount * oddsOf(bet)
    }
    best = Math.max(best, win)
  }
  return Math.round(best * 100) / 100
}

// -------------------------------------------------------------- statistiche

export type Share = { count: number; percent: number }
export type PocketFrequency = {
  pocket: number
  count: number
  /** estrazioni dall'ultima uscita (0 = ultima), null se mai uscito */
  drawsSinceLast: number | null
}
export const SECTORS = ['A', 'B', 'C', 'D', 'E', 'F'] as const

export type TableStats = {
  draws: number
  colors: Record<PocketColor, Share>
  parity: Record<'even' | 'odd', Share>
  halves: Record<'low' | 'high', Share>
  dozens: [Share, Share, Share]
  sectors: Share[]
  colorHalves: Record<'red' | 'black', { low: Share; high: Share }>
  hot: PocketFrequency[]
  cold: PocketFrequency[]
  /** uscite per casella */
  counts: Map<number, number>
}

export type Latecomer = { pocket: number; delay: number }

/** Caselle assenti da più giri, dai contatori salvati nel DB. */
export function topLatecomers(
  counters: LatecomerCounters,
  variant: RouletteVariant,
  count: number,
): Latecomer[] {
  return pocketsOf(variant)
    .map((pocket) => ({ pocket, delay: counters.delays[pocket] ?? 0 }))
    .sort((a, b) => b.delay - a.delay || a.pocket - b.pocket)
    .slice(0, count)
}

/** Statistiche del tavolo, come computeStats di pg-roulette; `results` dal più recente. */
export function computeStats(
  results: number[],
  variant: RouletteVariant,
  hotColdCount = 5,
): TableStats {
  const nonZero = results.filter((p) => !isZero(p))
  const share = (count: number, total: number): Share => ({
    count,
    percent: total === 0 ? 0 : Math.round((count / total) * 1000) / 10,
  })
  const count = (list: number[], test: (p: number) => boolean) =>
    list.filter(test).length

  const frequencies: PocketFrequency[] = pocketsOf(variant).map((pocket) => {
    const lastIndex = results.indexOf(pocket)
    return {
      pocket,
      count: count(results, (p) => p === pocket),
      drawsSinceLast: lastIndex === -1 ? null : lastIndex,
    }
  })
  const absence = (f: PocketFrequency) =>
    f.drawsSinceLast ?? Number.POSITIVE_INFINITY
  const hot = frequencies
    .filter((f) => f.count > 0)
    .sort((a, b) => b.count - a.count || absence(a) - absence(b))
    .slice(0, hotColdCount)
  const cold = [...frequencies]
    .sort((a, b) => a.count - b.count || absence(b) - absence(a))
    .slice(0, hotColdCount)

  const halvesOf = (color: 'red' | 'black') => {
    const drawn = nonZero.filter((p) => colorOf(p) === color)
    return {
      low: share(
        count(drawn, (p) => p <= 18),
        drawn.length,
      ),
      high: share(
        count(drawn, (p) => p >= 19),
        drawn.length,
      ),
    }
  }
  const dozen = (k: number) =>
    share(
      count(nonZero, (p) => p > (k - 1) * 12 && p <= k * 12),
      nonZero.length,
    )

  return {
    draws: results.length,
    colors: {
      red: share(
        count(results, (p) => colorOf(p) === 'red'),
        results.length,
      ),
      black: share(
        count(results, (p) => colorOf(p) === 'black'),
        results.length,
      ),
      green: share(count(results, isZero), results.length),
    },
    parity: {
      even: share(
        count(nonZero, (p) => p % 2 === 0),
        nonZero.length,
      ),
      odd: share(
        count(nonZero, (p) => p % 2 === 1),
        nonZero.length,
      ),
    },
    halves: {
      low: share(
        count(nonZero, (p) => p <= 18),
        nonZero.length,
      ),
      high: share(
        count(nonZero, (p) => p >= 19),
        nonZero.length,
      ),
    },
    dozens: [dozen(1), dozen(2), dozen(3)],
    sectors: SECTORS.map((_, i) =>
      share(
        count(nonZero, (p) => p >= i * 6 + 1 && p <= i * 6 + 6),
        nonZero.length,
      ),
    ),
    colorHalves: { red: halvesOf('red'), black: halvesOf('black') },
    hot,
    cold,
    counts: new Map(frequencies.map((f) => [f.pocket, f.count])),
  }
}

// -------------------------------------------------------------- giro e dati

/** Secondi di cilindro dopo la chiusura del giro (Round.php). */
export const WHEEL_SECONDS = 16

/**
 * Letture di /api/event/list: una subito dopo la partenza del prossimo giro
 * (il suo risultato e il giro nuovo in coda), non a intervallo fisso. Fra
 * una partenza e l'altra (2 minuti) non cambia nulla.
 */
const AFTER_START_MS = 2000
const MIN_REFRESH_MS = 3000
/** lettura di sicurezza (es. orologio del dispositivo spostato) */
const MAX_REFRESH_MS = 60000

export type RouletteEvents = Pick<
  RouletteChannel,
  'next_events' | 'prev_events' | 'stats' | 'latecomers'
> & {
  /** istante (ms) a cui si riferiscono i campi `since` */
  fetchedAt: number
}

/**
 * Prossimi giri e ultimi risultati del canale, riletti da /api/event/list.
 * Finché la prima lettura non arriva usa i dati di cashier_init.
 */
export function useRouletteEvents(
  channel: RouletteChannel | undefined,
): RouletteEvents | undefined {
  const channelId = channel?.id
  const [state, setState] = useState<
    (RouletteEvents & { channelId: number }) | undefined
  >()
  const [initialFetchedAt] = useState(() => Date.now())

  useEffect(() => {
    if (!channelId) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    // giro di cui si aspetta il risultato (`pal-evento`)
    let awaiting: string | undefined

    const schedule = (delay: number) => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(load, delay)
    }

    const load = async () => {
      // senza una risposta valida si riprova fra 15 secondi
      let delay = MAX_REFRESH_MS / 4
      // scheda nascosta: nessuna lettura, si riprende al ritorno
      if (document.hidden) {
        timer = undefined
        return
      }
      const initCode = localStorage.getItem('initCode')
      try {
        if (initCode) {
          const response = await fetch(`${PGVIRTUAL_API_URL}/api/event/list`, {
            headers: {
              accept: 'application/json',
              authorization: `Bearer ${initCode}`,
              operator: getOperatorFromUrl('sc'),
            },
            mode: 'cors',
            credentials: 'include',
          })
          if (response.ok) {
            const data = await response.json()
            const found = (
              Array.isArray(data?.channels) ? data.channels : []
            ).find((c: any) => Number(c?.id) === channelId)
            if (found) {
              type Ev = {
                int_pal_id: number
                int_event_id: number
                since: number
                result?: unknown
                is_void?: boolean
              }
              const uid = (e: Ev) => `${e.int_pal_id}-${e.int_event_id}`
              const settled = ((found.prev_events ?? []) as Ev[]).some(
                (e) => uid(e) === awaiting && (e.result || e.is_void),
              )
              // prossima partenza fra `since` secondi
              const next = ((found.next_events ?? []) as Ev[])
                .filter((e) => Number(e.since) > 0)
                .sort((a, b) => Number(a.since) - Number(b.since))[0]
              if (awaiting && !settled && !next?.since) {
                // nessun giro in coda: si continua a leggere a intervalli
                delay = MIN_REFRESH_MS
              } else if (
                awaiting &&
                !settled &&
                next &&
                uid(next) !== awaiting
              ) {
                // il giro atteso è partito ma il risultato non c'è ancora
                delay = MIN_REFRESH_MS
              } else if (next) {
                awaiting = uid(next)
                delay = Math.min(
                  Math.max(
                    Number(next.since) * 1000 + AFTER_START_MS,
                    MIN_REFRESH_MS,
                  ),
                  MAX_REFRESH_MS,
                )
              } else {
                delay = MAX_REFRESH_MS
              }
            }
            if (found && !stopped) {
              setState({
                channelId,
                next_events: found.next_events ?? [],
                prev_events: found.prev_events ?? [],
                stats: found.stats,
                latecomers: found.latecomers,
                fetchedAt: Date.now(),
              })
            }
          }
        }
      } catch {
        // rete assente: si riprova alla lettura successiva
      }
      if (!stopped) schedule(delay)
    }

    // ritorno sulla scheda: lettura immediata
    const onVisibility = () => {
      if (!document.hidden && !stopped) schedule(0)
    }
    document.addEventListener('visibilitychange', onVisibility)

    load()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [channelId])

  // dati del canale giusto, altrimenti quelli di cashier_init
  if (state && state.channelId === channelId) return state
  if (!channel) return undefined
  return {
    next_events: channel.next_events,
    prev_events: channel.prev_events,
    stats: channel.stats,
    latecomers: channel.latecomers,
    fetchedAt: initialFetchedAt,
  }
}
