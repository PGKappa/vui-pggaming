'use client'
import { DesktopBettingSlip } from '@/virtual-components/lazy-components'
import MobileBottomBar, {
  MOBILE_BAR_SPACE,
} from '@/virtual-components/mobile-bottom-bar'
import RouletteStats, {
  COLOR_CLASS,
} from '@/virtual-components/roulette/roulette-stats'
import RouletteTable, {
  CHIPS,
  chipClassFor,
  shortAmount,
} from '@/virtual-components/roulette/roulette-table'
import RouletteWheel, {
  WheelBall,
} from '@/virtual-components/roulette/roulette-wheel'
import '@/virtual-components/roulette/roulette.css'
import { UpcomingEventsCarousel } from '@/virtual-components/upcoming-events-carousel'
import { BetsContext } from '@/virtual-contexts/bets-context'
import { RootContext } from '@/virtual-contexts/root-context'
import {
  findRouletteChannels,
  RouletteChannel,
  RouletteVariant,
} from '@/virtual-lib/channels'
import {
  Bet as RouletteBet,
  betFromKey,
  colorOf,
  computeStats,
  topLatecomers,
  labelOf,
  useRouletteEvents,
  WHEEL_SECONDS,
} from '@/virtual-lib/roulette'
import {
  rouletteSounds,
  useRouletteSoundsEnabled,
} from '@/virtual-lib/roulette-sounds'
import {
  rouletteBetOf,
  rouletteDiscipline,
  rouletteSlipBet,
} from '@/virtual-lib/roulette-slip'
import { Bet, UpcomingEvent } from '@/virtual-lib/types'
import useAutoAdvanceEvent from '@/virtual-lib/use-auto-advance-event'
import { useNow } from '@/virtual-lib/use-clock'
import { cn } from '@/virtual-lib/utils'
import { t } from 'i18next'
import { Barlow_Condensed } from 'next/font/google'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  PointerEvent as ReactPointerEvent,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

// Roulette con la grafica della skin /mobile/ di pg-roulette (statistiche,
// ruota, tavolo verticale, fiches) dentro l'impaginazione degli altri giochi:
// carosello dei prossimi giri in alto e schedina condivisa a destra (in
// basso su mobile). Una sola pagina per entrambe le roulette: la variante si
// sceglie dal menu e resta nell'indirizzo (?variant=european|american).
//
// Il giro: puntate aperte fino a T meno event_closes_in_seconds; da T il core
// rende visibile il risultato e la ruota, grande al centro, gira per
// WHEEL_SECONDS; il numero resta al centro qualche secondo e poi cerchiato
// sul tappeto fino al giro successivo.

const barlow = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-barlow',
  display: 'swap',
})

/** Secondi con il numero al centro della ruota, prima di tornare al tavolo. */
const CENTER_SECONDS = 3

const formatCountdown = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function RoulettePage() {
  const { cashierData, getCurrencySymbol } = useContext(RootContext)
  const { betEntries, changeRouletteStake } = useContext(BetsContext)
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const now = useNow()

  const channels = useMemo(
    () =>
      findRouletteChannels(
        Array.isArray(cashierData?.channels) ? cashierData.channels : [],
      ),
    [cashierData],
  )
  const requested = searchParams.get('variant')
  const channel: RouletteChannel | undefined =
    channels.find((c) => c.variant === requested) ?? channels[0]
  const events = useRouletteEvents(channel)
  const variant: RouletteVariant = channel?.variant ?? 'european'
  const discipline = rouletteDiscipline(variant)
  const currencySymbol = getCurrencySymbol?.() || '€'
  const closesIn = Number(
    cashierData?.game_statics?.[channel?.game_id ?? '']
      ?.event_closes_in_seconds ?? 5,
  )

  const selectVariant = (next: RouletteVariant) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set('variant', next)
    router.replace(`${pathname}?${params.toString()}`)
  }

  // prossimi giri nel carosello, come le corse: il timer arriva a zero alla
  // chiusura delle puntate
  const upcoming = useMemo<UpcomingEvent[]>(() => {
    if (!events) return []
    return (events.next_events ?? []).map((e) => ({
      id: Number(e.int_event_id),
      extId: String(e.int_pal_id),
      discipline,
      name: `${t('roulette')} ${t(`roulette_${variant}`)}`,
      startTime: e.start_time,
      time: new Date(events.fetchedAt + e.since * 1000 - closesIn * 1000),
      duration: 0,
    }))
  }, [events, discipline, variant, closesIn])

  const [selectedEvent, setSelectedEvent] = useState<UpcomingEvent>()
  // il giro scelto deve essere fra quelli del carosello: all'apertura la
  // cassa può venire dalla cache (salvata quando c'erano altri giri, es. solo
  // quelli del giorno dopo) e l'elenco aggiornato arriva poco dopo. Se il giro
  // scelto non c'è più si passa al primo ancora aperto.
  useEffect(() => {
    const now = Date.now()
    const open = upcoming.filter((e) => e.time.getTime() > now)
    if (open.length === 0) return
    const listed =
      selectedEvent?.discipline === discipline &&
      open.some((e) => e.id === selectedEvent.id)
    if (!listed) setSelectedEvent(open[0])
  }, [upcoming, discipline, selectedEvent])
  useAutoAdvanceEvent(upcoming, selectedEvent, setSelectedEvent)

  // suoni del tavolo: tic negli ultimi secondi delle puntate e campana alla
  // chiusura (il carosello passa da solo al giro successivo)
  const [soundOn, setSoundOn] = useRouletteSoundsEnabled()
  const secondsLeft = selectedEvent
    ? Math.ceil((selectedEvent.time.getTime() - now) / 1000)
    : 0
  useEffect(() => {
    if (secondsLeft >= 1 && secondsLeft <= 5) rouletteSounds()?.tick()
  }, [secondsLeft])
  const previousEventRef = useRef<UpcomingEvent>()
  useEffect(() => {
    const previous = previousEventRef.current
    previousEventRef.current = selectedEvent
    if (
      previous &&
      selectedEvent &&
      previous.id !== selectedEvent.id &&
      previous.discipline === selectedEvent.discipline &&
      previous.time.getTime() <= Date.now() + 1000
    ) {
      rouletteSounds()?.betsClosed()
    }
  }, [selectedEvent])

  // ultime fiches posate, per il tasto annulla
  const [history, setHistory] = useState<
    { market: string; bet: Bet; amount: number }[]
  >([])
  const [chipValue, setChipValue] = useState<number>(1)
  useEffect(() => setHistory([]), [discipline])
  useEffect(() => {
    if (betEntries.length === 0) setHistory([])
  }, [betEntries.length])

  // trascinamento delle fiches: fantasma e casella sotto il puntatore
  const ghostRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<number | null>(null)

  // funzione stabile per il tavolo (memo): chiama sempre l'ultima `place`
  const placeRef = useRef<(bet: RouletteBet) => void>(() => {})
  const onPlace = useCallback((bet: RouletteBet) => placeRef.current(bet), [])

  if (!channel || !events) {
    return (
      <div className="flex h-40 w-full items-center justify-center text-muted-foreground">
        {t('roulette_not_available')}
      </div>
    )
  }

  // istanti assoluti (ms) dai campi `since` della lettura
  const at = (since: number) => events.fetchedAt + since * 1000
  const event =
    selectedEvent?.discipline === discipline ? selectedEvent : undefined
  const bettingOpen = !!event && event.time.getTime() > now

  // fiches dell'evento scelto, dalla schedina
  const chips: Record<string, number> = {}
  let tableTotal = 0
  for (const entry of betEntries) {
    if (entry.bet.discipline !== discipline) continue
    if (entry.bet.event.number !== event?.id) continue
    const bet = rouletteBetOf(entry.market, entry.bet.option.outcome)
    if (!bet) continue
    chips[bet.key] = entry.stake ?? 0
    tableTotal += entry.stake ?? 0
  }

  // risultati, dal più recente; quello del giro in corso si svela all'arrivo
  const drawn = (events.prev_events ?? []).filter((e) => e.result && !e.is_void)
  const latest = drawn[0]
  const landsAt = latest ? at(latest.since) + WHEEL_SECONDS * 1000 : 0
  const landed = !latest || now >= landsAt
  const visible = (landed ? drawn : drawn.slice(1)).map((e) => ({
    pocket: e.result!.pocket,
    id: `${e.int_pal_id}-${e.int_event_id}`,
  }))
  // statistiche sugli ultimi giri salvati nel DB (events.stats); il giro in
  // corso entra solo quando il cilindro si ferma. Senza il campo (backend non
  // aggiornato) si usano gli ultimi risultati di prev_events.
  const latestId = latest ? `${latest.int_pal_id}-${latest.int_event_id}` : ''
  const statsPockets = events.stats
    ? !landed && events.stats.last_id === latestId
      ? events.stats.pockets.slice(1)
      : events.stats.pockets
    : visible.map((r) => r.pocket)
  // 8 caldi e 8 freddi: riempiono la colonna delle statistiche a 1080
  const stats = computeStats(statsPockets, variant, 8)
  // ritardatari dal DB: come sopra, il giro in corso conta da quando si ferma
  const latecomerCounters = events.latecomers
    ? !landed && events.latecomers.last_id === latestId
      ? events.latecomers.previous
      : events.latecomers.current
    : null
  const latecomers = latecomerCounters
    ? topLatecomers(latecomerCounters, variant, 8)
    : undefined

  let ball: WheelBall = { mode: 'idle' }
  if (latest?.result) {
    const id = `${latest.int_pal_id}-${latest.int_event_id}`
    ball = landed
      ? { mode: 'rest', pocket: latest.result.pocket, id }
      : { mode: 'spin', pocket: latest.result.pocket, landsAt, id }
  }
  const drawing = !!latest && now < landsAt + CENTER_SECONDS * 1000
  const showCenter = !!latest?.result && landed && drawing

  const place = (bet: RouletteBet, amount = chipValue) => {
    if (!event || !bettingOpen) return
    const slipBet = rouletteSlipBet(
      bet,
      { id: event.id, palimpsestId: event.extId, closesAt: event.time },
      variant,
    )
    changeRouletteStake(bet.market, slipBet, amount)
    setHistory((h) => [...h, { market: bet.market, bet: slipBet, amount }])
    rouletteSounds()?.chip()
  }
  placeRef.current = (bet) => place(bet)
  const undo = () => {
    const step = history[history.length - 1]
    if (!step) return
    setHistory((h) => h.slice(0, -1))
    changeRouletteStake(step.market, step.bet, -step.amount)
    rouletteSounds()?.chipRemoved()
  }

  // fiche trascinata: un clic senza spostamento sceglie solo la fiche
  const startDrag = (value: number, e: ReactPointerEvent) => {
    e.preventDefault()
    setChipValue(value)
    const startX = e.clientX
    const startY = e.clientY
    let moved = false
    let target: Element | null = null
    const cellAt = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.closest('.pgr [data-key]') ?? null
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) {
        return
      }
      if (!moved) {
        moved = true
        setDragging(value)
      }
      if (ghostRef.current) {
        ghostRef.current.style.left = `${ev.clientX}px`
        ghostRef.current.style.top = `${ev.clientY}px`
      }
      const under = cellAt(ev.clientX, ev.clientY)
      if (under !== target) {
        target?.classList.remove('bersaglio')
        target = under
        target?.classList.add('bersaglio')
      }
    }
    const end = (ev: PointerEvent) => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('pointercancel', end)
      target?.classList.remove('bersaglio')
      setDragging(null)
      if (!moved) return
      const key = cellAt(ev.clientX, ev.clientY)?.getAttribute('data-key')
      const bet = key ? betFromKey(key) : undefined
      if (bet) place(bet, value)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', end)
    document.addEventListener('pointercancel', end)
  }

  return (
    <>
      <div
        className={`mx-auto ${MOBILE_BAR_SPACE} grid w-full max-w-[1920px] grid-cols-1 items-start gap-3 bg-columnL-background p-2 text-columnL-foreground sm:p-3 xl:grid-cols-[minmax(0,1fr)_400px]`}
      >
        <div className="flex min-w-0 flex-col gap-3">
          {/* prossimi giri, come le corse di cani e cavalli */}
          <div className="w-full min-w-0">
            <UpcomingEventsCarousel
              selectedEvent={event}
              setSelectedEvent={setSelectedEvent}
              events={upcoming}
            />
          </div>

          <div
            className={cn('pgr', barlow.variable, drawing && 'in-estrazione')}
          >
            <section className="pannello pannello-stat">
              <header className="testata">
                {t('roulette_statistics')}
                <small>{t('roulette_last_n', { n: stats.draws })}</small>
              </header>
              <RouletteStats stats={stats} latecomers={latecomers} />
            </section>

            <section className="pannello pannello-tavolo">
              <header className="testata">
                <select
                  className="scelta"
                  aria-label={t('roulette')}
                  value={variant}
                  onChange={(e) =>
                    selectVariant(e.target.value as RouletteVariant)
                  }
                >
                  {channels.map((c) => (
                    <option key={c.id} value={c.variant}>
                      {`${t('roulette')} ${t(`roulette_${c.variant}`)}`}
                    </option>
                  ))}
                </select>
                {event && (
                  <span className="evento">
                    ID<b>{event.id}</b>
                  </span>
                )}
                <span className={cn('stato', !bettingOpen && 'chiusura')}>
                  {bettingOpen
                    ? t('roulette_place_bets')
                    : t('roulette_bets_closed')}
                  <strong>
                    {event
                      ? formatCountdown(event.time.getTime() - now)
                      : '--:--'}
                  </strong>
                </span>
              </header>
              <div className="tappeto">
                <RouletteTable
                  variant={variant}
                  chips={chips}
                  locked={!bettingOpen}
                  lastPocket={
                    landed ? latest?.result?.pocket : visible[0]?.pocket
                  }
                  winPocket={showCenter ? latest?.result?.pocket : undefined}
                  counts={stats.counts}
                  onPlace={onPlace}
                />

                <aside className="fiches">
                  {CHIPS.map((chip) => (
                    <button
                      key={chip.value}
                      type="button"
                      className={cn(
                        'fiche',
                        chip.cls,
                        chip.value === chipValue && 'scelta',
                      )}
                      onPointerDown={(e) => startDrag(chip.value, e)}
                      aria-label={`${chip.value} ${currencySymbol}`}
                    >
                      <span>{chip.value}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="annulla"
                    onClick={undo}
                    disabled={history.length === 0}
                    aria-label={t('roulette_undo')}
                    title={t('roulette_undo')}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M9 14L4 9l5-5" />
                      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
                    </svg>
                  </button>
                </aside>
              </div>
            </section>

            <section className="pannello pannello-ruota">
              <header className="testata">
                {t('roulette_last_numbers')}
                <button
                  type="button"
                  className="audio"
                  onClick={() => setSoundOn(!soundOn)}
                  aria-pressed={soundOn}
                  aria-label={t(
                    soundOn ? 'roulette_sound_off' : 'roulette_sound_on',
                  )}
                  title={t(
                    soundOn ? 'roulette_sound_off' : 'roulette_sound_on',
                  )}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 9h4l5-4v14l-5-4H4z" />
                    {soundOn ? (
                      <>
                        <path d="M16.5 8.5a5 5 0 0 1 0 7" />
                        <path d="M19 6a8.5 8.5 0 0 1 0 12" />
                      </>
                    ) : (
                      <path d="M17 9l5 6M22 9l-5 6" />
                    )}
                  </svg>
                </button>
              </header>
              <div className={cn('scena', drawing && 'estrazione')}>
                <div className="ruota" aria-hidden="true">
                  <RouletteWheel variant={variant} ball={ball} />
                  {/* ID dell'evento estratto, sopra la ruota nel popup */}
                  {drawing && latest && (
                    <span className="evento-estrazione">
                      ID<b>{latest.int_event_id}</b>
                    </span>
                  )}
                  {showCenter && latest?.result && (
                    <span
                      className={cn(
                        'numero-centro',
                        latest.result.color === 'red' && 'n-rosso',
                        latest.result.color === 'green' && 'n-verde',
                      )}
                    >
                      {latest.result.label}
                    </span>
                  )}
                </div>
                <div className="ultimi-giro">
                  {visible.slice(0, 10).map((r) => (
                    <span key={r.id} className={COLOR_CLASS[colorOf(r.pocket)]}>
                      {labelOf(r.pocket)}
                    </span>
                  ))}
                </div>
                <div className="giocato">
                  {t('total_played')}
                  <strong>
                    {currencySymbol} {tableTotal.toFixed(2)}
                  </strong>
                </div>
              </div>
            </section>

            {dragging !== null && (
              <div
                ref={ghostRef}
                className={cn('fiche-trascinata', chipClassFor(dragging))}
                style={{ left: -100, top: -100 }}
              >
                {shortAmount(dragging)}
              </div>
            )}
          </div>
        </div>

        {/* schedina condivisa con gli altri giochi */}
        <div className="hidden xl:block xl:h-[max(calc(100vh-84px),716px)] [@media(min-height:800px)]:xl:sticky [@media(min-height:800px)]:xl:top-3">
          <div className="h-full">
            <DesktopBettingSlip />
          </div>
        </div>
      </div>
      <MobileBottomBar />
    </>
  )
}

export default function Page() {
  // useSearchParams richiede un Suspense con output: 'export'
  return (
    <Suspense fallback={null}>
      <RoulettePage />
    </Suspense>
  )
}
