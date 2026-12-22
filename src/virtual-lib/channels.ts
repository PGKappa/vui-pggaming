import { Discipline } from './types'

const isString = (value: unknown): value is string => typeof value === 'string'

export function findRacingChannel(
  channels: any[],
  discipline: 'DOGS' | 'DOGS8' | 'HORSES',
) {
  switch (discipline) {
    case 'DOGS':
      return channels.find(
        (c) =>
          (isString(c?.game_id) &&
            /dog/i.test(c.game_id) &&
            !/8/.test(c.game_id)) ||
          (isString(c?.name) &&
            /dog|grey/i.test(c.name) &&
            !/8/.test(c.name) &&
            !/8/.test(c.game_id || '')),
      )
    case 'DOGS8':
      return channels.find(
        (c) =>
          (isString(c?.game_id) && /dogs?8/i.test(c.game_id)) ||
          (isString(c?.name) && /dog.*8|grey.*8/i.test(c.name)),
      )
    case 'HORSES':
      return channels.find(
        (c) =>
          (isString(c?.game_id) && /horse/i.test(c.game_id)) ||
          (isString(c?.name) && /horse|cavall/i.test(c.name)),
      )
  }
}

const FOOTBALL_STREAM_URL =
  'https://st12.net4media.net:8082/nuvometa/c510a754-V140-Trident-Football-492d2a7a15b5/playlist.m3u8'

export type DisciplineStream = {
  urls: string[]

  embedded: boolean
}

export function getDisciplineStream(
  cashierData: any,
  discipline: Discipline,
): DisciplineStream | undefined {
  if (discipline === Discipline.FOOTBALL) {
    return { urls: [FOOTBALL_STREAM_URL], embedded: false }
  }
  // la roulette non ha video: la ruota è disegnata nella pagina
  if (
    discipline === Discipline.ROULETTE ||
    discipline === Discipline.ROULETTE_US
  ) {
    return undefined
  }

  const channels: any[] = Array.isArray(cashierData?.channels)
    ? cashierData.channels
    : []
  const channel =
    discipline === Discipline.DOGS
      ? // come gli eventi: solo i cani a 6 ripiegano sul primo canale
        (findRacingChannel(channels, 'DOGS') ?? channels[0])
      : findRacingChannel(channels, discipline)

  const stream = channel?.stream
  const values: unknown[] = Array.isArray(stream?.url)
    ? stream.url
    : [stream?.url]
  const urls = values
    .filter(isString)
    .flatMap((value) => value.split(';'))
    .map((url) => url.trim())
    .filter((url) => url !== '')
  if (urls.length === 0) return undefined

  return { urls, embedded: stream?.type === 'embedded' }
}

export type RouletteVariant = 'european' | 'american'

export type RouletteChannel = {
  id: number
  name?: string
  game_id: string
  variant: RouletteVariant
  next_events?: {
    int_pal_id: number
    int_event_id: number
    since: number
    start_time: string
  }[]
  prev_events?: {
    int_pal_id: number
    int_event_id: number
    start_time: string
    since: number
    is_void?: boolean
    result?: { pocket: number; label: string; color: 'red' | 'black' | 'green' }
  }[]
  /** ultimi risultati salvati nel DB, per le statistiche (dal più recente) */
  stats?: {
    draws: number
    /** `pal-evento` del giro più recente in `pockets` */
    last_id: string | null
    pockets: number[]
  }
  /** ritardatari salvati nel DB (tabella latecomers), aggiornati a ogni giro */
  latecomers?: {
    /** `pal-evento` dell'ultima estrazione contata in `current` */
    last_id: string | null
    current: LatecomerCounters | null
    /** contatori prima di `last_id`, finché il cilindro non si ferma */
    previous: LatecomerCounters | null
  } | null
}

export type LatecomerCounters = {
  draws: number
  /** per casella (indice = casella, 37 = "00"): giri dall'ultima uscita */
  delays: number[]
  /** per casella: uscite totali */
  counts: number[]
  /** chances semplici, dozzine e colonne: giri dall'ultima uscita */
  chances: Record<string, number>
}

// Canali roulette restituiti da cashier_init: game_id "roulette37" (europea,
// 37 caselle) o "roulette38" (americana, con lo 00), categoria "number".
export function findRouletteChannels(channels: any[]): RouletteChannel[] {
  return channels
    .filter((c) => isString(c?.game_id) && /^roulette\d+$/i.test(c.game_id))
    .map((c) => ({
      ...c,
      id: Number(c.id),
      variant: /38$/.test(c.game_id) ? 'american' : 'european',
    }))
}
