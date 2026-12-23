'use client'

import { RootContext } from '@/virtual-contexts/root-context'
import {
  EVENT_INFO_FRESH_MS,
  fetchEventInfo,
  getCachedEventInfo,
} from '@/virtual-lib/event-info-cache'
import { Discipline, UpcomingRace } from '@/virtual-lib/types'
import { useClockEffect } from '@/virtual-lib/use-clock'
import i18n, { t } from 'i18next'
import Image from 'next/image'
import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { LazyLatecomersDialog } from './lazy-components'
import { ChevronDown } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/virtual-components/ui/dialog'
import { usePathname, useRouter } from 'next/navigation'

export default function LiveMatchInfo(
  props: {
    /** se passati, mostra il tasto che apre/chiude video e ultimi risultati */
    mediaOpen?: boolean
    onToggleMedia?: () => void
  } = {},
) {
  const { mediaOpen, onToggleMedia } = props
  const { liveRound, upcomingEvents, upcomingRounds } = useContext(RootContext)
  // ID della prossima corsa, aggiornato insieme all'orario
  const [nextEventId, setNextEventId] = useState<number | string | null>(null)
  const [nextEventStartTime, setNextEventStartTime] = useState<Date | null>(
    null,
  )
  const [isLatecomersOpen, setIsLatecomersOpen] = useState(false)
  const [isInfoOpen, setIsInfoOpen] = useState(false)
  const [raceInfo, setRaceInfo] = useState<UpcomingRace>()
  const router = useRouter()

  // apre la pagina ricerca risultati mantenendo init_code, skin, operator...
  const openSearchResults = () =>
    router.push(`/virtual/results${window.location.search}`)

  const getInitCode = () => localStorage.getItem('initCode')

  // Regolamento del gioco, come il tasto "i" della cassa: manuale diverso per
  // i levrieri a 8; disponibile in it/en/es/fr, altrimenti in inglese
  const getInfoLink = () => {
    const language = (i18n.language || 'en').slice(0, 2)
    const lang = ['it', 'en', 'es', 'fr'].includes(language) ? language : 'en'
    const manual = pathname?.includes('dogs8')
      ? 'RD-RH_8_Gamingmanual'
      : 'RD-RH_Gamingmanual'
    // copia locale (public/manuals) del manuale su cloudfront: stessa origine,
    // così si può applicare la scrollbar sottile dentro l'iframe
    return `/manuals/${manual}_${lang}.html`
  }

  const applyThinScrollbar = (
    event: React.SyntheticEvent<HTMLIFrameElement>,
  ) => {
    const doc = event.currentTarget.contentDocument
    if (!doc || doc.getElementById('thin-scrollbar-style')) return
    const style = doc.createElement('style')
    style.id = 'thin-scrollbar-style'
    style.textContent = `
      ::-webkit-scrollbar { width: 0.25rem; height: 0.25rem; }
      ::-webkit-scrollbar-thumb { background: #cdd2dc; border-radius: 0.125rem; }
      ::-webkit-scrollbar-thumb:hover { background: #b8bec9; }
      ::-webkit-scrollbar-track { background: transparent; }
      @supports not selector(::-webkit-scrollbar) {
        html { scrollbar-width: thin; scrollbar-color: #cdd2dc transparent; }
      }`
    doc.head.appendChild(style)
  }

  // percorso dal router: window.location, durante la navigazione interna,
  // può essere ancora quello della pagina precedente (es. /virtual/bets)
  const pathname = usePathname()

  const getCurrentDiscipline = useCallback((): Discipline => {
    const path = pathname ?? ''
    // dogs8 prima di dogs: '/virtual/dogs8' contiene anche 'dogs'
    if (path.includes('dogs8')) {
      return Discipline.DOGS8
    } else if (path.includes('dogs')) {
      return Discipline.DOGS
    } else if (path.includes('horses')) {
      return Discipline.HORSES
    } else {
      return Discipline.FOOTBALL
    }
  }, [pathname])

  // Aggiorna il prossimo evento a ogni secondo (orologio condiviso); lo stato
  // cambia solo quando cambia davvero, così il riquadro non si ridisegna a
  // ogni secondo
  const setStartTimeIfChanged = (time: Date | null) =>
    setNextEventStartTime((prev) =>
      prev?.getTime() === time?.getTime() ? prev : time,
    )

  useClockEffect(() => {
    const updateNextEvent = () => {
      const discipline = getCurrentDiscipline()
      const now = new Date()

      if (discipline === Discipline.FOOTBALL) {
        setNextEventId(null)
        if (liveRound) {
          setStartTimeIfChanged(new Date(liveRound.startingAt))
          return
        }
        const nextRound = upcomingRounds?.[0]
        if (nextRound?.mag_event?.[0]?.startTime) {
          setStartTimeIfChanged(new Date(nextRound.mag_event[0].startTime))
          return
        }
      } else {
        const disciplineEvents = upcomingEvents
          ?.filter((event) => event.discipline === discipline)
          ?.filter((event) => new Date(event.time) > now) // FILTRA EVENTI PASSATI
          ?.sort(
            (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime(),
          ) // ORDINA PER TEMPO

        const nextEvent = disciplineEvents?.[0] // Prende il primo evento futuro
        if (nextEvent) {
          setStartTimeIfChanged(new Date(nextEvent.time))
          setNextEventId(nextEvent.id ?? null)
          return
        }
      }

      setStartTimeIfChanged(null)
      setNextEventId(null)
    }

    updateNextEvent()
  }, [getCurrentDiscipline, liveRound, upcomingEvents, upcomingRounds])

  // Trova il prossimo evento per i latecomers
  const nextEvent = useMemo(() => {
    const discipline = getCurrentDiscipline()
    if (discipline === Discipline.FOOTBALL) return null

    const now = new Date()
    const disciplineEvents = upcomingEvents
      ?.filter((event) => event.discipline === discipline)
      ?.filter((event) => new Date(event.time) > now)
      ?.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime())

    return disciplineEvents?.[0] || null
  }, [getCurrentDiscipline, upcomingEvents])

  // Carica i dettagli della corsa quando cambia nextEvent. Stessa cache della
  // scheda della corsa: spesso è la stessa corsa e la chiamata non si ripete
  useEffect(() => {
    if (!nextEvent || nextEvent.discipline === Discipline.FOOTBALL) {
      setRaceInfo(undefined)
      return
    }
    if (!getInitCode()) return

    let cancelled = false
    const cached = getCachedEventInfo(nextEvent.extId, nextEvent.id)
    if (cached) setRaceInfo(cached.data)

    if (!cached || Date.now() - cached.fetchedAt >= EVENT_INFO_FRESH_MS) {
      fetchEventInfo(nextEvent.extId, nextEvent.id)
        .then((upcomingRace) => {
          if (!cancelled) setRaceInfo(upcomingRace)
        })
        .catch((error) => {
          console.error('Error fetching event info:', error)
          if (!cancelled && !cached) setRaceInfo(undefined)
        })
    }

    return () => {
      cancelled = true
    }
  }, [nextEvent])

  const shouldShowLatecomersButton = useMemo(() => {
    const discipline = getCurrentDiscipline()
    return (
      discipline === Discipline.DOGS ||
      discipline === Discipline.DOGS8 ||
      discipline === Discipline.HORSES
    )
  }, [getCurrentDiscipline])

  const disciplineInfo = useMemo(() => {
    const discipline = getCurrentDiscipline()

    switch (discipline) {
      case Discipline.DOGS:
        return {
          icon: (
            <Image
              src="/virtual-icons/dog.png"
              alt="Dogs"
              width={64}
              height={64}
              className="size-6 object-contain sm:size-8"
            />
          ),
          name: t('real_greyhounds'),
          track: `${t('track')} 6`,
        }
      case Discipline.DOGS8:
        return {
          icon: (
            <Image
              src="/virtual-icons/dog.png"
              alt="Dogs 8"
              width={64}
              height={64}
              className="size-6 object-contain sm:size-8"
            />
          ),
          name: t('real_greyhounds'),
          track: `${t('track')} 8`,
        }
      case Discipline.HORSES:
        return {
          icon: (
            <Image
              src="/virtual-icons/horse.png"
              alt="Horses"
              width={64}
              height={64}
              className="size-6 object-contain sm:size-8"
            />
          ),
          name: t('real_horses'),
          track: `${t('track')} 6`,
        }
      default:
        return {
          icon: (
            <Image
              src="/virtual-icons/soccer.png"
              alt="Football"
              width={64}
              height={64}
              className="size-6 object-contain brightness-0 invert sm:size-7"
            />
          ),
          name: t('football'),
          track: null,
        }
    }
  }, [getCurrentDiscipline])

  if (!nextEventStartTime) return null

  // Formatta il tempo come HH:MM. Le corse partono al minuto esatto: l'orario
  // calcolato da `since` può cadere qualche istante prima (12:19:59), quindi
  // si arrotonda al minuto più vicino invece di troncare
  const formattedTime = new Date(
    Math.round(nextEventStartTime.getTime() / 60000) * 60000,
  ).toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <>
      {/* Corse: su desktop la barra segue la griglia video (2/3) + ultimi
          risultati (1/3), così "Prossima corsa" finisce dove finisce il video
          e i tasti stanno sopra gli ultimi risultati, a ogni risoluzione: le
          tre colonne sono sempre uguali (come la griglia del video) e sono i
          tasti a rimpicciolirsi (testo e padding scalano con la larghezza).
          La scritta "Prossima corsa" resta sempre visibile da sm in su (se
          manca spazio si accorcia il nome del circuito). Sotto lg (tablet e
          mobile) va su due righe: titolo e orario, poi tasti e accordion */}
      <div
        className={`flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-2 bg-card-header px-3 py-2 text-card-header-foreground shadow-sm lg:h-12 lg:flex-nowrap lg:py-0 ${
          shouldShowLatecomersButton
            ? 'lg:grid lg:grid-cols-3 lg:px-0'
            : ''
        }`}
      >
        <div className="flex min-w-0 flex-1 basis-full items-center justify-between gap-2 sm:gap-3 lg:col-span-2 lg:basis-auto lg:pl-3">
          <div className="flex min-w-0 flex-row items-center gap-2 sm:gap-3">
            {/* badge "Live" lampeggiante: la gara nel video è in diretta */}
            <span
              className="flex h-6 shrink-0 animate-pulse items-center gap-1 bg-red-600 px-1.5 text-[0.625rem] font-bold uppercase leading-none tracking-wide text-white sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-xs"
              title={t('live')}
            >
              <span className="size-1.5 rounded-full bg-white sm:size-2" />
              Live
            </span>
            {disciplineInfo.icon}
            {/* mobile: font più piccolo, circuito sempre sulla seconda riga;
                da sm in su tutto su una riga separato da " - " */}
            <span className="text-[0.625rem] font-bold uppercase leading-tight sm:truncate sm:text-xs sm:tracking-wide">
              {disciplineInfo.name}
              {disciplineInfo.track && (
                <>
                  <span className="hidden sm:inline"> - </span>
                  <span className="block sm:inline">
                    {disciplineInfo.track}
                  </span>
                </>
              )}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* ID della prossima corsa, lo stesso del carosello e delle quote */}
            {nextEventId !== null && (
              // stesso font di "Prossima corsa"; numero in bianco pieno, "ID" e "-" attenuati come la scritta
              <span className="text-xs font-semibold uppercase tabular-nums">
                <span className="opacity-75">ID</span>{' '}
                <span className="text-white">{nextEventId}</span>{' '}
                <span className="ml-1 opacity-75">-</span>
              </span>
            )}
            <span className="hidden whitespace-nowrap text-xs font-semibold uppercase opacity-75 sm:inline">
              {t('next_race')}
            </span>
            <span className="bg-white px-1.5 py-px text-base font-bold tabular-nums text-card-foreground sm:px-2 sm:py-0.5 sm:text-lg">
              {formattedTime}
            </span>
          </div>
        </div>

        {(shouldShowLatecomersButton || onToggleMedia) && (
          // lg: separatore grigio a tutta altezza tra orario e tasti (come
          // quelli dell'intestazione della tabella quote), a metà del gap
          <div className="flex w-full shrink-0 items-center justify-end gap-3 lg:relative lg:w-auto lg:min-w-0 lg:gap-1.5 2xl:gap-3 lg:self-stretch lg:pr-3 lg:before:absolute lg:before:inset-y-0 lg:before:-left-[0.4062rem] lg:before:w-px lg:before:bg-white/15 lg:before:content-['']">
            {/* i tre tasti riempiono la colonna: il primo parte dove inizia
                la tabella ultimi risultati. Larghezza uguale (1fr) quando
                c'è spazio, altrimenti ognuno almeno quanto il suo testo */}
            {shouldShowLatecomersButton && (
              <div className="grid flex-1 grid-cols-3 gap-2 lg:min-w-0 lg:grid-cols-[repeat(3,minmax(max-content,1fr))] lg:gap-1 2xl:gap-2 min-[1800px]:gap-3">
                <button
                  type="button"
                  className="flex h-9 items-center justify-center rounded-sm bg-secondary px-1 text-center text-[0.6875rem] font-semibold uppercase leading-tight text-secondary-foreground transition-opacity hover:opacity-85 sm:px-2 sm:text-xs lg:whitespace-nowrap xl:px-1.5 xl:text-[0.625rem] min-[1440px]:text-[0.6875rem] 2xl:px-2 2xl:text-xs min-[1800px]:px-3 min-[1800px]:text-sm"
                  onClick={() => setIsLatecomersOpen(true)}
                  title={t('latecomers')}
                >
                  <span>{t('latecomers')}</span>
                </button>

                <button
                  type="button"
                  className="flex h-9 items-center justify-center rounded-sm bg-secondary px-1 text-center text-[0.6875rem] font-semibold uppercase leading-tight text-secondary-foreground transition-opacity hover:opacity-85 sm:px-2 sm:text-xs lg:whitespace-nowrap xl:px-1.5 xl:text-[0.625rem] min-[1440px]:text-[0.6875rem] 2xl:px-2 2xl:text-xs min-[1800px]:px-3 min-[1800px]:text-sm"
                  onClick={openSearchResults}
                  title={t('results')}
                >
                  <span>{t('results')}</span>
                </button>

                <button
                  type="button"
                  className="flex h-9 items-center justify-center rounded-sm bg-secondary px-1 text-center text-[0.6875rem] font-semibold uppercase leading-tight text-secondary-foreground transition-opacity hover:opacity-85 sm:px-2 sm:text-xs lg:whitespace-nowrap xl:px-1.5 xl:text-[0.625rem] min-[1440px]:text-[0.6875rem] 2xl:px-2 2xl:text-xs min-[1800px]:px-3 min-[1800px]:text-sm"
                  onClick={() => setIsInfoOpen(true)}
                  title={t('game_rules')}
                >
                  <span>Info</span>
                </button>
              </div>
            )}

            {onToggleMedia && (
              <button
                type="button"
                aria-expanded={mediaOpen}
                onClick={onToggleMedia}
                className="flex size-9 shrink-0 items-center justify-center text-card-header-foreground transition-opacity hover:opacity-75 lg:-mr-2"
              >
                <ChevronDown
                  className={`size-5 transition-transform ${
                    mediaOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>
        )}
      </div>

      <Dialog open={isInfoOpen} onOpenChange={setIsInfoOpen}>
        <DialogContent className="left-0 top-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 gap-0 overflow-hidden border-0 p-0 [&>button:last-child]:top-3">
          <DialogHeader className="flex h-12 shrink-0 items-center justify-center bg-card-header px-4 py-0 text-card-header-foreground">
            <DialogTitle>{t('game_rules').toUpperCase()}</DialogTitle>
          </DialogHeader>
          {isInfoOpen && (
            <iframe
              src={getInfoLink()}
              onLoad={applyThinScrollbar}
              className="min-h-0 w-full flex-1 border-0 bg-white"
              title={t('game_rules')}
            />
          )}
        </DialogContent>
      </Dialog>

      <LazyLatecomersDialog
        isOpen={isLatecomersOpen}
        onOpenChange={setIsLatecomersOpen}
        raceInfo={raceInfo}
        discipline={getCurrentDiscipline() as 'DOGS' | 'DOGS8' | 'HORSES'}
      />
    </>
  )
}
