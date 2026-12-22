// La roulette nella schedina condivisa con gli altri giochi: ogni casella
// puntata è una riga (BetEntry) con il suo importo (`stake`), come vuole
// game-roulette (schedina singola, un importo per selezione, sistema "1").

import { t } from 'i18next'
import { RouletteVariant } from './channels'
import {
  Bet as RouletteBet,
  betFromKey,
  BetMarket,
  labelOf,
  oddsOf,
  potentialWin,
  SECTORS,
} from './roulette'
import { Bet, BetEntry, Discipline } from './types'

export const ROULETTE_DISCIPLINES = [
  Discipline.ROULETTE,
  Discipline.ROULETTE_US,
] as const

export const isRouletteDiscipline = (discipline: Discipline | string) =>
  (ROULETTE_DISCIPLINES as readonly string[]).includes(discipline)

export const isRouletteEntry = (entry: BetEntry) =>
  isRouletteDiscipline(entry.bet.discipline)

export const rouletteDiscipline = (variant: RouletteVariant) =>
  variant === 'american' ? Discipline.ROULETTE_US : Discipline.ROULETTE

export const rouletteVariantOf = (
  discipline: Discipline | string,
): RouletteVariant =>
  discipline === Discipline.ROULETTE_US ? 'american' : 'european'

/** game_id del core per la disciplina. */
export const rouletteGameId = (discipline: Discipline | string) =>
  discipline === Discipline.ROULETTE_US ? 'roulette38' : 'roulette37'

/** Puntata del tappeto a partire da mercato e selezione della schedina. */
export const rouletteBetOf = (market: string, selection: string) =>
  betFromKey(selection === market ? market : `${market}:${selection}`)

/** Riga di schedina per una casella del tappeto, su un evento. */
export function rouletteSlipBet(
  bet: RouletteBet,
  event: {
    id: number
    palimpsestId?: string
    /** chiusura delle puntate */
    closesAt: Date
  },
  variant: RouletteVariant,
): Bet {
  return {
    event: {
      name: `${t('roulette')} ${t(`roulette_${variant}`)}`,
      number: event.id,
      startingAt: event.closesAt,
      palimpsestId: event.palimpsestId,
    },
    discipline: rouletteDiscipline(variant),
    competitors: '',
    option: { outcome: bet.selection, decPrice: oddsOf(bet) },
    track: variant,
  }
}

/** Vincita massima delle righe di roulette in schedina, evento per evento. */
export function rouletteSlipPotentialWin(entries: BetEntry[]) {
  const byEvent = new Map<string, BetEntry[]>()
  for (const entry of entries) {
    const key = `${entry.bet.discipline}_${entry.bet.event.number}`
    byEvent.set(key, [...(byEvent.get(key) ?? []), entry])
  }
  let total = 0
  for (const group of byEvent.values()) {
    const variant = rouletteVariantOf(group[0].bet.discipline)
    const bets = group.flatMap((entry) => {
      const bet = rouletteBetOf(entry.market, entry.bet.option.outcome)
      return bet ? [{ bet, amount: entry.stake ?? 0 }] : []
    })
    total += potentialWin(variant, bets)
  }
  return Math.round(total * 100) / 100
}

/** Nome del mercato, come nel catalogo di game-roulette. */
export function rouletteMarketName(market: string, selection: string) {
  if (market === 'straight' && (selection === '0' || selection === '00')) {
    return t('roulette_market_zero')
  }
  switch (market as BetMarket) {
    case 'red':
    case 'black':
      return t('roulette_market_color')
    case 'even':
    case 'odd':
      return t('roulette_market_parity')
    case 'low':
    case 'high':
      return t('roulette_market_half')
    case 'low_red':
    case 'low_black':
    case 'high_red':
    case 'high_black':
      return t('roulette_market_half_color')
    default:
      return t(`roulette_market_${market}`)
  }
}

/** Selezione leggibile: numeri, dozzina, settore o chance. */
export function rouletteSelectionName(market: string, selection: string) {
  const bet = rouletteBetOf(market, selection)
  if (!bet) return selection
  switch (bet.market) {
    case 'straight':
      return labelOf(bet.pockets[0])
    case 'dozen':
      return `${bet.pockets[0]}-${bet.pockets[bet.pockets.length - 1]}`
    case 'sixline': {
      const sector = SECTORS[(bet.pockets[0] - 1) / 6]
      return `${bet.pockets[0]}-${bet.pockets[5]}${sector ? ` (${sector})` : ''}`
    }
    case 'split':
    case 'street':
    case 'corner':
      return bet.selection
    case 'low':
      return '1-18'
    case 'high':
      return '19-36'
    default:
      return t(`roulette_${bet.market}`)
  }
}
