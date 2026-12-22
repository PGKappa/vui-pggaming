'use client'

import { useClockEffect } from '@/virtual-lib/use-clock'
import { getBettingLimits } from '@/virtual-lib/betting-limits'
import { isRouletteDiscipline } from '@/virtual-lib/roulette-slip'
import { Bet, BetEntry, Selection, SubmittedTicket } from '@/virtual-lib/types'
import { RootContext } from '@/virtual-contexts/root-context'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

/**
 * Separa la chiave evento "DISCIPLINA_NUMERO" della schedina. Si divide
 * sull'ultimo "_" perché alcune discipline lo contengono già (ROULETTE_US).
 */
export function splitEventKey(eventKey: string): [string, string] {
  const at = eventKey.lastIndexOf('_')
  return at < 0
    ? ['', eventKey]
    : [eventKey.slice(0, at), eventKey.slice(at + 1)]
}

export type BetMode = 'SINGLE' | 'MULTIPLE' | 'SYSTEM'

const getEventStatus = (event: any): 'active' | 'expired' => {
  if (!event?.startingAt) return 'active'

  const now = new Date()
  const eventTime = new Date(event.startingAt)

  return now >= eventTime ? 'expired' : 'active'
}

export type BetsContextType = {
  betEntries: BetEntry[]
  betsByEvent: { [key: string]: BetEntry[] }
  lastId: number
  betMode: BetMode
  isSystemToggleEnabled: boolean
  systemToggleMode: 'multiple' | 'system'
  setSystemToggleMode: (mode: 'multiple' | 'system') => void
  addBet: (market: string, bet: Bet) => void
  removeBet: (
    marketName: string,
    option: Selection,
    teams: string,
    discipline: string,
    eventNumber: number,
  ) => void
  removeEventBets: (eventId: string) => void
  toggleEventBetsFixed: (eventId: string) => void
  removeAllBets: () => void
  restoreLastSubmittedTicket: () => void
  addBets: (market: string, bet: Bet[]) => void
  removeBets: (
    market: string,
    betIds: {
      option: Selection
      teams: string
      discipline: string
      eventNumber: number
    }[],
  ) => void
  /** roulette: aggiunge (o toglie, con importo negativo) fiches a una casella */
  changeRouletteStake: (market: string, bet: Bet, delta: number) => void
}

const defaultBetsContext: BetsContextType = {
  betEntries: [],
  betsByEvent: {},
  lastId: 0,
  betMode: 'SINGLE',
  isSystemToggleEnabled: false,
  systemToggleMode: 'multiple',
  setSystemToggleMode: () => {},
  addBet: () => {},
  removeBet: () => {},
  removeEventBets: () => {},
  toggleEventBetsFixed: () => {},
  removeAllBets: () => {},
  restoreLastSubmittedTicket: () => {},
  addBets: () => {},
  removeBets: () => {},
  changeRouletteStake: () => {},
}

export const BetsContext = createContext<BetsContextType>(defaultBetsContext)

// La roulette va in una schedina a parte: game-roulette rifiuta schedine con
// eventi di altri giochi, e le due roulette sono giochi diversi
const mixesGames = (entries: BetEntry[], discipline: string) =>
  entries.some(
    (entry) =>
      (isRouletteDiscipline(discipline) ||
        isRouletteDiscipline(entry.bet.discipline)) &&
      entry.bet.discipline !== discipline,
  )

const roundCents = (value: number) => Math.round(value * 100) / 100

// Raggruppa le scommesse per evento e disciplina
function getBetsByEvent(betEntries: BetEntry[]): { [key: string]: BetEntry[] } {
  return betEntries.reduce(
    (groupedBets: { [key: string]: BetEntry[] }, betEntry) => {
      const key = `${betEntry.bet.discipline}_${betEntry.bet.event.number}`
      if (!groupedBets[key]) {
        groupedBets[key] = []
      }
      groupedBets[key].push(betEntry)
      return groupedBets
    },
    {},
  )
}

// Carica il context dal localStorage
function getBetsContext(): BetsContextType {
  try {
    const betsContext = localStorage.getItem('betsContext')
    return betsContext
      ? ({
          ...JSON.parse(betsContext),
          betEntries: JSON.parse(betsContext).betEntries.map(
            (betEntry: BetEntry) => ({
              ...betEntry,
              bet: {
                ...betEntry.bet,
                event: {
                  ...betEntry.bet.event,
                  startingAt: new Date(betEntry.bet.event.startingAt),
                },
              },
            }),
          ),
          betsByEvent: getBetsByEvent(JSON.parse(betsContext).betEntries),
        } as BetsContextType)
      : defaultBetsContext
  } catch (error) {
    console.error('Failed to parse betsContext from localStorage:', error)
    return defaultBetsContext
  }
}

export default function BetsContextProvider(props: {
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const tRef = useRef(t)
  tRef.current = t
  const rootContext = useContext(RootContext)
  const { maxEvents, maxSelections } = getBettingLimits(
    rootContext?.cashierData,
  )
  // inizializzazione pigra: il localStorage si legge solo al primo render
  const [betsContext, setBetsContext] =
    useState<BetsContextType>(getBetsContext)
  const entriesRef = useRef(betsContext.betEntries)
  entriesRef.current = betsContext.betEntries
  const isRouletteSlip = betsContext.betEntries.some((entry) =>
    isRouletteDiscipline(entry.bet.discipline),
  )

  // Stato per il toggle Multiple/System
  const [systemToggleMode, setSystemToggleMode] = useState<
    'multiple' | 'system'
  >('multiple')

  // Calcola se il toggle System è abilitato
  const isSystemToggleEnabled = useMemo(() => {
    // roulette: sempre singola, con un importo per selezione
    if (isRouletteSlip) return false
    const eventGroups = Object.values(betsContext.betsByEvent)

    // Se almeno un evento ha 2+ bet -> SOLO SYSTEM (no toggle)
    const hasEventWithMultipleBets = eventGroups.some(
      (group) => group.length > 1,
    )
    if (hasEventWithMultipleBets) {
      return false
    }

    // Toggle abilitato solo se: esattamente 1 bet per evento su 2+ eventi diversi
    const eventsWithSingleBet = eventGroups.filter(
      (group) => group.length === 1,
    )
    return eventsWithSingleBet.length >= 2
  }, [betsContext.betsByEvent, isRouletteSlip])

  // Determina la modalità di betting (stessa regola del retail):
  // - più selezioni sullo stesso evento -> SYSTEM obbligatorio, anche con un
  //   solo evento (le quote dello stesso evento non si moltiplicano)
  // - 2+ eventi con una selezione ciascuno -> scelta dell'utente col toggle
  const betMode: BetMode = useMemo(() => {
    if (betsContext.betEntries.length <= 1 || isRouletteSlip) return 'SINGLE'
    const hasEventWithMultipleBets = Object.values(
      betsContext.betsByEvent,
    ).some((group) => group.length > 1)
    if (hasEventWithMultipleBets) return 'SYSTEM'
    if (isSystemToggleEnabled && systemToggleMode === 'system') return 'SYSTEM'
    return 'MULTIPLE'
  }, [
    betsContext.betEntries,
    betsContext.betsByEvent,
    isSystemToggleEnabled,
    systemToggleMode,
    isRouletteSlip,
  ])

  // Se il toggle non è più disponibile si torna alla multipla
  useEffect(() => {
    if (!isSystemToggleEnabled && systemToggleMode === 'system') {
      setSystemToggleMode('multiple')
    }
  }, [isSystemToggleEnabled, systemToggleMode])

  // Cleanup automatico di scommesse scadute, a ogni secondo dell'orologio
  // condiviso (fermo con la scheda nascosta, rieseguito al ritorno)
  useClockEffect(() => {
    const cleanupExpiredBets = () => {
      const activeBets = betsContext.betEntries.filter((entry) => {
        return getEventStatus(entry.bet.event) === 'active'
      })

      if (activeBets.length !== betsContext.betEntries.length) {
        const removedCount = betsContext.betEntries.length - activeBets.length
        setBetsContext((prev) => ({
          ...prev,
          betEntries: activeBets,
          betsByEvent: getBetsByEvent(activeBets),
        }))
        toast.warning(
          removedCount > 1
            ? tRef.current('event_started_removed_plural', {
                count: removedCount,
              })
            : tRef.current('event_started_removed', { count: removedCount }),
        )
      }
    }

    cleanupExpiredBets()
  }, [betsContext.betEntries])

  // Limiti di selezioni ed eventi da cashier_init, applicati sempre (come il
  // retail): la modalità può diventare SYSTEM proprio con la nuova selezione
  const checkSystemLimits = useCallback(
    (newEntries: BetEntry[]): boolean => {
      const allEntries = [...betsContext.betEntries, ...newEntries]

      if (allEntries.length > maxSelections) {
        toast.error(
          tRef.current('max_bet_entries_system', { max: maxSelections }),
        )
        return false
      }

      const eventsSet = new Set<string>()
      allEntries.forEach((entry) => {
        eventsSet.add(`${entry.bet.discipline}_${entry.bet.event.number}`)
      })

      if (eventsSet.size > maxEvents) {
        toast.error(tRef.current('max_events_system', { max: maxEvents }))
        return false
      }

      return true
    },
    [betsContext.betEntries, maxEvents, maxSelections],
  )

  // Aggiungi scommessa
  const addBet = useCallback(
    (market: string, bet: Bet) => {
      const newEntry = { id: betsContext.lastId + 1, bet, market }
      if (mixesGames(betsContext.betEntries, bet.discipline)) {
        toast.error(tRef.current('roulette_slip_mixed'))
        return
      }
      if (!checkSystemLimits([newEntry])) {
        return
      }

      setBetsContext((prev) => ({
        ...prev,
        betEntries: [...prev.betEntries, newEntry],
        lastId: prev.lastId + 1,
      }))
    },
    [betsContext.lastId, betsContext.betEntries, checkSystemLimits],
  )

  // Rimuovi scommessa: solo quella della corsa indicata (stesso mercato e
  // stesso numero su altre corse restano in schedina)
  const removeBet = (
    marketName: string,
    option: Selection,
    teams: string,
    discipline: string,
    eventNumber: number,
  ) => {
    setBetsContext((prev) => ({
      ...prev,
      betEntries: prev.betEntries.filter(
        (betEntry) =>
          betEntry.market !== marketName ||
          betEntry.bet.competitors !== teams ||
          betEntry.bet.option.outcome !== option.outcome ||
          betEntry.bet.discipline !== discipline ||
          betEntry.bet.event.number !== eventNumber,
      ),
    }))
  }

  // Rimuovi scommesse di un evento (eventKey = "DISCIPLINE_NUMBER")
  const removeEventBets = (eventKey: string) => {
    const [discipline, eventNumber] = splitEventKey(eventKey)
    setBetsContext((prev) => ({
      ...prev,
      betEntries: prev.betEntries.filter(
        (betEntry) =>
          betEntry.bet.event.number !== parseInt(eventNumber) ||
          betEntry.bet.discipline !== discipline,
      ),
    }))
  }

  // Toggle fixed per evento (eventKey = "DISCIPLINE_NUMBER")
  const toggleEventBetsFixed = (eventKey: string) => {
    const [discipline, eventNumber] = splitEventKey(eventKey)
    setBetsContext((prev) => ({
      ...prev,
      betEntries: prev.betEntries.map((betEntry) => {
        if (
          betEntry.bet.event.number === parseInt(eventNumber) &&
          betEntry.bet.discipline === discipline
        ) {
          return { ...betEntry, fixed: !betEntry.fixed }
        }
        return betEntry
      }),
    }))
  }

  // Rimuovi tutte le scommesse
  const removeAllBets = () => {
    setBetsContext((prev) => ({ ...prev, betEntries: [], lastId: 0 }))
  }

  // Ripristina ultimo ticket
  const restoreLastSubmittedTicket = () => {
    const stored = localStorage.getItem('lastSubmittedTicket')
    if (!stored) {
      toast.error(tRef.current('no_last_ticket'))
      return
    }

    const lastTicket: SubmittedTicket = JSON.parse(stored)
    if (!lastTicket) return

    setBetsContext((prev) => ({
      ...prev,
      betEntries: lastTicket.betEntries,
      lastId:
        lastTicket.betEntries.length > 0
          ? Math.max(...lastTicket.betEntries.map((b) => b.id))
          : 0,
    }))
  }

  // Aggiungi multiple scommesse
  const addBets = useCallback(
    (market: string, bets: Bet[]) => {
      // scarta le giocate già presenti (stesso mercato, evento ed esito):
      // "Seleziona tutto" non deve creare doppioni
      const isSameBet = (entry: BetEntry, bet: Bet) =>
        entry.market === market &&
        entry.bet.discipline === bet.discipline &&
        entry.bet.event.number === bet.event.number &&
        entry.bet.option.outcome === bet.option.outcome
      const freshBets = bets.filter(
        (bet, index) =>
          !betsContext.betEntries.some((entry) => isSameBet(entry, bet)) &&
          bets.findIndex(
            (other) =>
              other.discipline === bet.discipline &&
              other.event.number === bet.event.number &&
              other.option.outcome === bet.option.outcome,
          ) === index,
      )
      if (freshBets.length === 0) return
      if (
        freshBets.some((bet) =>
          mixesGames(betsContext.betEntries, bet.discipline),
        )
      ) {
        toast.error(tRef.current('roulette_slip_mixed'))
        return
      }

      const newEntries = freshBets.map((bet, index) => ({
        id: betsContext.lastId + index + 1,
        bet,
        market,
      }))

      if (!checkSystemLimits(newEntries)) {
        return
      }

      setBetsContext((prev) => {
        return {
          ...prev,
          betEntries: [...prev.betEntries, ...newEntries],
          lastId: prev.lastId + newEntries.length,
        }
      })
    },
    [betsContext.lastId, betsContext.betEntries, checkSystemLimits],
  )

  // Roulette: fiches su una casella. La riga nasce alla prima fiche, somma le
  // successive e sparisce quando l'importo torna a zero (annulla). Nessun
  // limite di selezioni del sistema: la schedina è singola.
  const changeRouletteStake = useCallback(
    (market: string, bet: Bet, delta: number) => {
      if (delta > 0 && mixesGames(entriesRef.current, bet.discipline)) {
        toast.error(tRef.current('roulette_slip_mixed'))
        return
      }
      setBetsContext((prev) => {
        const index = prev.betEntries.findIndex(
          (entry) =>
            entry.market === market &&
            entry.bet.discipline === bet.discipline &&
            entry.bet.event.number === bet.event.number &&
            entry.bet.option.outcome === bet.option.outcome,
        )
        if (index < 0) {
          if (delta <= 0) return prev
          return {
            ...prev,
            betEntries: [
              ...prev.betEntries,
              { id: prev.lastId + 1, market, bet, stake: roundCents(delta) },
            ],
            lastId: prev.lastId + 1,
          }
        }
        const stake = roundCents((prev.betEntries[index].stake ?? 0) + delta)
        return {
          ...prev,
          betEntries:
            stake > 0
              ? prev.betEntries.map((entry, i) =>
                  i === index ? { ...entry, stake } : entry,
                )
              : prev.betEntries.filter((_, i) => i !== index),
        }
      })
    },
    [],
  )

  // Rimuovi multiple scommesse
  const removeBets = (
    market: string,
    betIds: {
      option: Selection
      teams: string
      discipline: string
      eventNumber: number
    }[],
  ) => {
    setBetsContext((prev) => ({
      ...prev,
      betEntries: prev.betEntries.filter(
        (betEntry) =>
          betEntry.market !== market ||
          !betIds.some(
            (id) =>
              betEntry.bet.option.outcome === id.option.outcome &&
              betEntry.bet.competitors === id.teams &&
              betEntry.bet.discipline === id.discipline &&
              betEntry.bet.event.number === id.eventNumber,
          ),
      ),
    }))
  }

  // Aggiorna betsByEvent quando cambiano le scommesse
  useEffect(() => {
    setBetsContext((prev) => ({
      ...prev,
      betsByEvent: getBetsByEvent(betsContext.betEntries),
    }))
  }, [betsContext.betEntries])

  // Aggiorna il context con le funzioni
  useEffect(() => {
    setBetsContext((prev) => ({
      ...prev,
      betMode,
      isSystemToggleEnabled,
      systemToggleMode,
      setSystemToggleMode,
      addBet,
      removeBet,
      removeEventBets,
      toggleEventBetsFixed,
      removeAllBets,
      restoreLastSubmittedTicket,
      addBets,
      removeBets,
      changeRouletteStake,
    }))
  }, [
    changeRouletteStake,
    addBet,
    addBets,
    betMode,
    isSystemToggleEnabled,
    systemToggleMode,
    setSystemToggleMode,
  ])

  // Salva nel localStorage
  useEffect(() => {
    if (!betsContext) return
    localStorage.setItem('betsContext', JSON.stringify(betsContext))
  }, [betsContext])

  return (
    <BetsContext.Provider value={betsContext}>
      {props.children}
    </BetsContext.Provider>
  )
}
