'use client'
import { DesktopBettingSlip } from '@/virtual-components/lazy-components'
import Leaderboard from '@/virtual-components/leaderboard'
import MobileBottomBar, {
  MOBILE_BAR_SPACE,
  MobileBarSheetItem,
} from '@/virtual-components/mobile-bottom-bar'
import LiveMatchInfo from '@/virtual-components/live-match-info'
import LiveRoundScores from '@/virtual-components/live-round-scores'
import LiveRoundStatistics, {
  type SelectedMatch,
} from '@/virtual-components/live-round-statistics'
import LoadingSpinner from '@/virtual-components/loading-spinner'
import MatchBettingOptions from '@/virtual-components/match-betting-options'
import MatchEndBadge from '@/virtual-components/match-end-badge'
import MatchResult from '@/virtual-components/match-result'
import MatchStatisticsCard from '@/virtual-components/match-statistics-card'
import UpcomingRoundCard from '@/virtual-components/upcoming-round-card'
import VideoStreamCard from '@/virtual-components/video-stream-card'
import { useSoccerStandings } from '@/retail-lib/soccer-standings'
import { RootContext } from '@/virtual-contexts/root-context'
import { Market, Discipline } from '@/virtual-lib/types'
import { cn } from '@/virtual-lib/utils'
import { useTranslation } from 'react-i18next'
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'

type MatchBetOptions = {
  round: {
    name: string
    number: number
    startingAt: Date
  }
  teams: string
  markets: Market[]
  eventId?: number
  groupId?: number
}

// Mobile (sotto lg): le tre colonne non stanno affiancate e in fila la pagina
// diventa lunghissima, con le partite da giocare in fondo. Un selettore sotto
// il video divide la pagina in due viste: "Partite" (quote e mercati) e
// "In diretta" (punteggi, statistiche e risultato della giornata in corso).
type MobileView = 'matches' | 'live'

export default function Home() {
  const { t } = useTranslation()
  const [mobileView, setMobileView] = useState<MobileView>('matches')
  const { upcomingRounds, liveRound } = useContext(RootContext)
  // Stessa classifica della cassa, ancorata al campionato delle partite in
  // cartellone. Una sola connessione al feed per la pagina, passata ai due
  // riquadri.
  const partitaInCartellone = upcomingRounds?.[0]?.mag_event?.[0]?.eventIdentity
  const standings = useSoccerStandings(
    partitaInCartellone?.eventId,
    partitaInCartellone?.groupId,
  )
  const [matchBetOptions, setMatchBetOptions] = useState<MatchBetOptions>()

  // apertura dei mercati di un evento: porta all'inizio dei mercati
  const marketsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (matchBetOptions)
      marketsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [matchBetOptions])

  const [selectedMatch, setSelectedMatch] = useState<SelectedMatch>()
  // Il dettaglio porta gia' le sue statistiche: chiude quella di fianco, per
  // non mostrare due volte la stessa cosa.
  const apriDettaglio: Dispatch<SetStateAction<MatchBetOptions | undefined>> = (
    value,
  ) => {
    setMatchBetOptions(value)
    setSelectedMatch(undefined)
    setMobileView('matches')
  }

  const highlightedTeams = useMemo(() => {
    return selectedMatch ? selectedMatch.teams.split(' - ') : []
  }, [selectedMatch])

  return (
    <>
      <div
        className={`mx-auto ${MOBILE_BAR_SPACE} grid w-full max-w-[120rem] grid-cols-1 justify-center gap-3 bg-columnL-background p-2 text-columnL-foreground sm:p-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:mb-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_25rem]`}
      >
        {/* First column - top content */}
        <div className="flex min-w-0 flex-col items-center gap-3">
          <div className="flex w-full flex-col gap-3">
            <LiveMatchInfo />
            <VideoStreamCard
              streamUrl={liveRound?.streamUrl}
              discipline={Discipline.FOOTBALL}
            />
          </div>
          <MatchEndBadge discipline={Discipline.FOOTBALL} />

          {/* selettore delle due viste, solo mobile */}
          <div
            role="tablist"
            className="grid w-full grid-cols-2 gap-1 rounded-sm bg-card-header p-1 lg:hidden"
          >
            {(
              [
                ['matches', t('mobile_tab_matches')],
                ['live', t('mobile_tab_live')],
              ] as const
            ).map(([view, label]) => (
              <button
                key={view}
                type="button"
                role="tab"
                aria-selected={mobileView === view}
                onClick={() => setMobileView(view)}
                className={cn(
                  'h-10 rounded-sm text-sm font-semibold uppercase transition-colors',
                  mobileView === view
                    ? 'bg-white text-card-header'
                    : 'text-card-header-foreground/85',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {matchBetOptions && (
            <div
              ref={marketsRef}
              className={cn(
                'w-full scroll-mt-3',
                mobileView === 'live' && 'hidden lg:block',
              )}
            >
              <MatchBettingOptions
                round={matchBetOptions.round}
                teams={matchBetOptions.teams}
                markets={matchBetOptions.markets}
                eventId={matchBetOptions.eventId}
                groupId={matchBetOptions.groupId}
                standings={standings.rankings}
                close={() => setMatchBetOptions(undefined)}
              />
            </div>
          )}
          {!upcomingRounds && (
            <div className="flex justify-center">
              <LoadingSpinner />
            </div>
          )}

          {/* Upcoming rounds - visible on desktop */}
          <div className="hidden w-full lg:block">
            {upcomingRounds && !matchBetOptions && (
              <ol className="w-full space-y-7">
                {upcomingRounds.map((round) => (
                  <li key={round.scheduleId}>
                    <UpcomingRoundCard
                      round={round}
                      viewMatchBettingOptions={apriDettaglio}
                    />
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        {/* Second column content - appears after first column but before upcoming rounds on mobile */}
        <div
          className={cn(
            'min-w-0 space-y-3',
            mobileView === 'matches' && 'hidden lg:block',
          )}
        >
          <LiveRoundScores />
          {selectedMatch ? (
            <MatchStatisticsCard
              teams={selectedMatch.teams}
              markets={selectedMatch.markets}
              eventId={selectedMatch.eventId}
              groupId={selectedMatch.groupId}
              standings={standings.rankings}
              onBack={() => setSelectedMatch(undefined)}
            />
          ) : (
            <LiveRoundStatistics onMatchSelect={setSelectedMatch} />
          )}
          <MatchResult />
          <div className="hidden lg:block">
            <Leaderboard
              highlightedTeams={highlightedTeams}
              standings={standings}
            />
          </div>
        </div>

        {/* Upcoming rounds - visible only on mobile, appears at the bottom */}
        <div className="block lg:hidden">
          {upcomingRounds && !matchBetOptions && mobileView === 'matches' && (
            <ol className="w-full space-y-7">
              {upcomingRounds.map((round) => (
                <li key={round.scheduleId}>
                  <UpcomingRoundCard
                    round={round}
                    viewMatchBettingOptions={apriDettaglio}
                  />
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Betting slip - rightmost column */}
        <div className="min-w-0 bg-background text-foreground">
          <div className="hidden xl:block xl:h-[max(calc(100vh-5.25rem),44.75rem)] [@media(min-height:800px)]:xl:sticky [@media(min-height:800px)]:xl:top-3">
            <DesktopBettingSlip />
          </div>
        </div>
      </div>
      <MobileBottomBar
        extra={
          <MobileBarSheetItem title={t('ranking')}>
            <Leaderboard
              highlightedTeams={highlightedTeams}
              standings={standings}
            />
          </MobileBarSheetItem>
        }
      />
    </>
  )
}
