'use client'
import { DesktopBettingSlip } from '@/virtual-components/lazy-components'
import MobileBottomBar, {
  MOBILE_BAR_SPACE,
} from '@/virtual-components/mobile-bottom-bar'
import LiveMatchInfo from '@/virtual-components/live-match-info'
import { UpcomingEventsCarousel } from '@/virtual-components/upcoming-events-carousel'
import UpcomingRaceCard from '@/virtual-components/upcoming-race-card'
import VideoStreamCard from '@/virtual-components/video-stream-card'
import PreviousResultsCard from '@/virtual-components/previous-results-card'
import MediaCollapse from '@/virtual-components/media-collapse'
import { RootContext } from '@/virtual-contexts/root-context'
import { Discipline, UpcomingEvent } from '@/virtual-lib/types'
import useAutoAdvanceEvent from '@/virtual-lib/use-auto-advance-event'
import { t } from 'i18next'
import { useContext, useEffect, useMemo, useState } from 'react'

export default function Home() {
  const { upcomingEvents, liveRound, previousResults } = useContext(RootContext)

  // Filtra eventi per cavalli
  const horseEvents = useMemo(() => {
    return (
      upcomingEvents?.filter((e) => e.discipline === Discipline.HORSES) || []
    )
  }, [upcomingEvents])

  // video e ultimi risultati, apribili/chiudibili dalla barra in alto
  const [mediaOpen, setMediaOpen] = useState(false)

  const [selectedEvent, setSelectedEvent] = useState<
    UpcomingEvent | undefined
  >()

  useEffect(() => {
    if (!selectedEvent && horseEvents.length > 0) {
      setSelectedEvent(horseEvents[0])
    }
  }, [horseEvents, selectedEvent])

  // quando l'evento selezionato scade passa subito a quello successivo
  useAutoAdvanceEvent(horseEvents, selectedEvent, setSelectedEvent)

  return (
    <>
      <div
        className={`mx-auto ${MOBILE_BAR_SPACE} grid w-full max-w-[120rem] grid-cols-1 items-start gap-3 bg-columnL-background p-2 text-columnL-foreground sm:p-3 xl:grid-cols-[minmax(0,1fr)_25rem]`}
      >
        {/* First column - contenuto principale */}
        <div className="flex min-w-0 flex-col items-center gap-3">
          <div className="flex w-full flex-col">
            <LiveMatchInfo
              mediaOpen={mediaOpen}
              onToggleMedia={() => setMediaOpen((open) => !open)}
            />
            {/* Video e Previous Results in due colonne affiancate; chiusi
                vengono smontati (dopo l'animazione), così il video non scarica il flusso */}
            <MediaCollapse open={mediaOpen}>
              <div className="grid h-full grid-cols-1 gap-3 pt-3 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <VideoStreamCard
                    streamUrl={liveRound?.streamUrl}
                    discipline={Discipline.HORSES}
                  />
                </div>
                {/* separatore verticale esattamente a metà dello spazio
                    (gap-3 = 0.75rem) tra video e ultimi risultati */}
                <div className="relative h-[23.75rem] lg:col-span-1 lg:h-auto lg:before:absolute lg:before:inset-y-0 lg:before:-left-[0.4062rem] lg:before:w-px lg:before:bg-gray-300 lg:before:content-['']">
                  <div className="h-full lg:absolute lg:inset-0">
                    <PreviousResultsCard
                      results={previousResults?.[Discipline.HORSES]}
                      discipline="HORSES"
                    />
                  </div>
                </div>
              </div>
            </MediaCollapse>
          </div>
          {/* Carosello eventi a tutta larghezza */}
          <div className="w-full min-w-0">
            <UpcomingEventsCarousel
              selectedEvent={selectedEvent}
              setSelectedEvent={setSelectedEvent}
              events={horseEvents}
            />
          </div>
          {selectedEvent ? (
            <UpcomingRaceCard race={selectedEvent} />
          ) : (
            <div className="flex h-40 w-full items-center justify-center bg-card text-muted-foreground shadow-sm">
              {t('no_event_selected')}
            </div>
          )}
        </div>

        {/* Second column - Betting slip */}
        <div className="hidden xl:block xl:h-[max(calc(100vh-5.25rem),44.75rem)] [@media(min-height:800px)]:xl:sticky [@media(min-height:800px)]:xl:top-3">
          <div className="h-full">
            <DesktopBettingSlip />
          </div>
        </div>
      </div>
      <MobileBottomBar />
    </>
  )
}
