'use client'

import { Button } from '@/retail-components/ui/button'
import { Calendar } from '@/retail-components/ui/calendar'
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/retail-components/ui/pagination'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/retail-components/ui/select'
import {
  useTicketList,
  parseTicketTime,
  getStatusDisplay,
  formatCurrency,
} from '@/retail-lib/use-ticket-list'
import { cn } from '@/retail-lib/utils'
import {
  ChevronDown,
  ChevronRight,
  LoaderCircle,
  RotateCw,
  X,
} from 'lucide-react'
import { format, startOfToday } from 'date-fns'
import { it } from 'date-fns/locale'
import { useContext, useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import TicketCheckDialog from '@/retail-components/ticket-check-dialog'
import { TicketListSourceContext } from '@/retail-lib/ticket-list-source'
import { type DateRange } from 'react-day-picker'

interface TicketListPageContentProps {
  returnPath: string
  variant?: 'standard' | 'calcio'
  /** se passato, mostra a sinistra del titolo una freccia per tornare indietro (web) */
  onBack?: () => void
  /** web: sotto la navbar del web (60px), senza il bordo bianco a sinistra
   * che in cassa separa la pagina dalla colonna laterale */
  fullWidth?: boolean
}

/** cerchio che gira, mostrato mentre la lista cerca i ticket */
function LoadingIndicator({ label }: { label: string }) {
  return (
    <span
      role="status"
      className="flex flex-col items-center justify-center gap-3 text-gray-400"
    >
      <LoaderCircle className="size-8 animate-spin text-tertiary" />
      <span>{label}...</span>
    </span>
  )
}

export default function TicketListPageContent({
  variant = 'standard',
  onBack,
  fullWidth = false,
}: TicketListPageContentProps) {
  const { t } = useTranslation()
  const sideBorder = fullWidth ? undefined : '1px solid white'
  // il web usa il proprio dettaglio ticket; la cassa quello retail
  const listSource = useContext(TicketListSourceContext)
  const DetailDialog = listSource.DetailDialog ?? TicketCheckDialog
  // mouse/dito su DETTAGLI: il dettaglio comincia a scaricarsi subito
  const prefetchDetail = (ticketId: number) =>
    listSource.prefetchDetail?.(Number(ticketId))
  // web: la pagina è a tutta larghezza, quindi filtri e testi della tabella
  // scalano a blocchi di risoluzione (in cassa restano le misure a 1920)
  // sotto lg (telefono) i filtri vanno su una griglia 2x2 a tutta larghezza
  const webFilterWidth =
    fullWidth && 'w-full lg:w-[180px] xl:w-[230px] 2xl:w-[286px]'
  // web, sotto lg: al posto della tabella a 9 colonne una lista di schede
  // (vedi sotto); tabella e legenda restano da lg in su
  // titolo sopra ogni filtro, come la lista ticket di stanleybet2026
  const filterLabelClass =
    'mb-[6px] pl-[15px] text-left text-[13px] font-bold uppercase text-accent-foreground lg:text-[16px]'
  const webDesktopOnly = fullWidth && 'hidden lg:flex'
  const [calendarMode, setCalendarMode] = useState<'single' | 'range'>('range')
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false)
  const datePickerRef = useRef<HTMLDivElement>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null)
  const [selectedTicketCandidates, setSelectedTicketCandidates] = useState<
    Array<string | number>
  >([])
  const [selectedTerminalId, setSelectedTerminalId] = useState<string | null>(
    null,
  )

  const {
    terminal,
    setTerminal,
    status,
    setStatus,
    payment,
    setPayment,
    discipline,
    setDiscipline,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    pageSize,
    setPageSize,
    currentPage,
    setCurrentPage,
    totalPages,
    items,
    info,
    loading,
    availableTerminals,
    currencySymbol,
    fetchTickets,
    disciplineMap,
  } = useTicketList()

  const buildTicketCandidates = (item: { ticket_id: number }) => {
    const raw = item as unknown as Record<string, unknown>
    const candidates = [
      raw.ticket_code,
      raw.code,
      raw.ticketId,
      raw.ext_ticket_id,
      raw.ticket_ref,
      item.ticket_id,
    ]
      .filter(
        (v): v is string | number =>
          typeof v === 'string' || typeof v === 'number',
      )
      .map((v) => (typeof v === 'string' ? v.trim() : v))
      .filter((v) => (typeof v === 'string' ? v.length > 0 : true))
    return Array.from(new Set(candidates))
  }

  const handleDetailsClick = (item: {
    ticket_id: number
    terminal_id?: string
  }) => {
    const candidates = buildTicketCandidates(item)
    const primary = candidates.find((v) => typeof v === 'number')
    const fallbackNumber = Number(item.ticket_id)
    setSelectedTicketCandidates(candidates)
    setSelectedTicketId(
      typeof primary === 'number'
        ? primary
        : Number.isFinite(fallbackNumber)
          ? fallbackNumber
          : null,
    )
    setSelectedTerminalId(item.terminal_id ?? null)
    setDialogOpen(true)
  }

  const handleStatusChange = (value: string) => {
    if (value === 'paid') {
      setStatus('all')
      setPayment('paid')
    } else if (value === 'unpaid') {
      setStatus('all')
      setPayment('unpaid')
    } else {
      setStatus(value)
      setPayment('all')
    }
  }

  const handleDateRangeSelect = (range: DateRange | undefined) => {
    setDateFrom(range?.from)
    setDateTo(range?.to)
  }

  const handleSingleDateSelect = (date: Date | undefined) => {
    setDateFrom(date)
    setDateTo(date)
  }

  const handleModeSwitch = (mode: 'single' | 'range') => {
    setCalendarMode(mode)
    // si riparte da oggi, il filtro data di default
    setDateFrom(startOfToday())
    setDateTo(startOfToday())
  }

  const dateRangeLabel = () => {
    if (dateFrom && dateTo) {
      const from = format(dateFrom, 'dd/MM/yy')
      const to = format(dateTo, 'dd/MM/yy')
      return from === to ? from : `${from} - ${to}`
    }
    if (dateFrom) return `${format(dateFrom, 'dd/MM/yy')} - ...`
    return '-'
  }

  const statusSelectValue =
    payment === 'paid' ? 'paid' : payment === 'unpaid' ? 'unpaid' : status

  const isCalcio = variant === 'calcio'

  const tableWrapperRef = useRef<HTMLDivElement>(null)
  const [rowHeight, setRowHeight] = useState(0)

  useEffect(() => {
    const measure = () => {
      if (!tableWrapperRef.current || items.length === 0) return
      const firstRow = tableWrapperRef.current.querySelector(
        'tbody tr',
      ) as HTMLTableRowElement | null
      if (!firstRow) return
      const h = firstRow.offsetHeight
      if (h > 0) setRowHeight(h)
    }
    measure()
    const obs = new ResizeObserver(measure)
    if (tableWrapperRef.current) obs.observe(tableWrapperRef.current)
    return () => obs.disconnect()
  }, [items])

  useEffect(() => {
    if (!isDatePickerOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      if (
        datePickerRef.current &&
        !datePickerRef.current.contains(e.target as Node)
      ) {
        setIsDatePickerOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isDatePickerOpen])

  // web: righe visibili nell'area della tabella (senza intestazione e
  // totali), per non riempire con righe vuote oltre lo schermo
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const [visibleRows, setVisibleRows] = useState(0)
  useEffect(() => {
    if (!fullWidth) return
    const measure = () => {
      const area = scrollAreaRef.current
      if (!area) return
      const head = area.querySelector('thead') as HTMLElement | null
      const totals = area.querySelector(
        '[data-ticket-totals]',
      ) as HTMLElement | null
      const available =
        area.clientHeight -
        (head?.offsetHeight ?? 0) -
        (totals?.offsetHeight ?? 0)
      const row = rowHeight > 0 ? rowHeight : 48
      setVisibleRows(Math.max(0, Math.floor(available / row)))
    }
    measure()
    const obs = new ResizeObserver(measure)
    if (scrollAreaRef.current) obs.observe(scrollAreaRef.current)
    return () => obs.disconnect()
  }, [fullWidth, rowHeight])

  // cassa: righe vuote fino al numero per pagina. Web: solo fino a riempire
  // lo spazio visibile, perché la tabella scorre (con 100 per pagina le
  // righe oltre lo schermo restavano tagliate e non raggiungibili)
  const fillerCount = Math.max(
    0,
    (fullWidth
      ? Math.min(parseInt(pageSize), visibleRows)
      : parseInt(pageSize)) - items.length,
  )

  // calendario: rosso in cassa, blu (colore dei tasti web) sul web
  const pick = (retail: string, web: string) => (fullWidth ? web : retail)
  const calendarClassNames = {
    months: 'flex flex-row space-x-4 w-full',
    month: 'space-y-4 flex-1',
    head_cell: 'text-gray-600 flex-1 font-semibold text-[0.8rem] text-center',
    cell: 'relative p-0 text-center text-sm text-gray-800 flex-1 focus-within:relative focus-within:z-20',
    day: 'h-8 w-full p-0 font-normal text-gray-800 bg-white border-0 aria-selected:opacity-100 hover:bg-gray-100 rounded-md',
    day_selected: pick(
      'bg-red-700 text-white hover:bg-red-800 focus:bg-red-700 focus:text-white rounded-md',
      'bg-[hsl(212,58%,51%)] text-white hover:bg-[hsl(212,58%,45%)] focus:bg-[hsl(212,58%,51%)] focus:text-white rounded-md',
    ),
    day_today: dateFrom
      ? ''
      : pick(
          'border border-red-700 font-bold text-red-700 rounded-md',
          'border border-[hsl(212,58%,51%)] font-bold text-[hsl(212,58%,51%)] rounded-md',
        ),
    day_outside: 'text-gray-300 opacity-50',
    day_disabled: 'text-gray-300 opacity-30',
    day_range_start: pick(
      '!bg-red-700 !text-white hover:!bg-red-800 rounded-l-md rounded-r-none',
      '!bg-[hsl(212,58%,51%)] !text-white hover:!bg-[hsl(212,58%,45%)] rounded-l-md rounded-r-none',
    ),
    day_range_end: pick(
      '!bg-red-700 !text-white hover:!bg-red-800 rounded-r-md rounded-l-none',
      '!bg-[hsl(212,58%,51%)] !text-white hover:!bg-[hsl(212,58%,45%)] rounded-r-md rounded-l-none',
    ),
    day_range_middle: pick(
      '!bg-red-100 !text-black rounded-none',
      '!bg-[hsl(212,58%,92%)] !text-black rounded-none',
    ),
    caption_label: 'text-sm font-semibold text-gray-800',
    nav_button:
      'h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 border border-gray-300 rounded flex items-center justify-center',
  }

  const dateRangeButton = (extraClass: string) => (
    <div
      className={cn('relative', fullWidth && 'w-full lg:w-auto')}
      ref={datePickerRef}
    >
      <Button
        variant="ticketFilter"
        className={cn(extraClass, 'justify-between pl-[15px] pr-[9px]')}
        onClick={() => setIsDatePickerOpen((prev) => !prev)}
      >
        <span>{dateFrom ? dateRangeLabel() : t('date', 'DATA')}</span>
        <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
      </Button>
      {isDatePickerOpen && (
        <div className="absolute left-0 top-full z-50 mt-1 w-auto min-w-full border bg-white shadow-md">
          {/* Toggle single / range */}
          <div className="flex" style={{ backgroundColor: '#EDEDED' }}>
            <button
              className={cn(
                'flex-1 border-b-[4px] py-2 text-sm font-semibold uppercase transition-colors',
                calendarMode === 'single'
                  ? pick(
                      'border-b-red-700 text-red-700',
                      'border-b-[hsl(212,58%,51%)] text-[hsl(212,58%,51%)]',
                    )
                  : 'border-b-transparent text-gray-600 hover:bg-gray-100',
              )}
              onClick={() => handleModeSwitch('single')}
            >
              {t('day', 'Giorno')}
            </button>
            <button
              className={cn(
                'flex-1 border-b-[4px] py-2 text-sm font-semibold uppercase transition-colors',
                calendarMode === 'range'
                  ? pick(
                      'border-b-red-700 text-red-700',
                      'border-b-[hsl(212,58%,51%)] text-[hsl(212,58%,51%)]',
                    )
                  : 'border-b-transparent text-gray-600 hover:bg-gray-100',
              )}
              onClick={() => handleModeSwitch('range')}
            >
              {t('period', 'Periodo')}
            </button>
          </div>

          {/* Calendario */}
          {calendarMode === 'single' ? (
            <Calendar
              mode="single"
              selected={dateFrom}
              onSelect={handleSingleDateSelect}
              initialFocus
              showOutsideDays={false}
              locale={it}
              classNames={calendarClassNames}
              className="w-full p-3"
            />
          ) : (
            <Calendar
              mode="range"
              selected={{ from: dateFrom, to: dateTo }}
              onSelect={handleDateRangeSelect}
              initialFocus
              showOutsideDays={false}
              locale={it}
              classNames={calendarClassNames}
              modifiersStyles={{
                range_middle: { backgroundColor: '#fee2e2', color: '#000000' },
              }}
              className="w-full p-3"
            />
          )}
        </div>
      )}
    </div>
  )

  const getDisciplineLabel = (ticketId: number) => {
    const d = disciplineMap[ticketId]
    if (!d) return '...'
    return d
      .split(',')
      .map((discipline) => {
        if (discipline === 'dogs') return t('dog_racing')
        if (discipline === 'horses') return t('horse_racing')
        if (discipline === 'soccer') return t('football')
        if (discipline === 'roulette') return t('roulette')
        return discipline
      })
      .join(' / ')
  }

  const thClass = (extra?: string) =>
    cn(
      'border-r border-card-header-foreground last:border-r-0',
      isCalcio
        ? 'bg-badge p-2 text-[16px]'
        : 'bg-accent p-1 text-[12px] lg:p-2 lg:text-[16px] uppercase',
      fullWidth &&
        'leading-tight lg:text-[13px] xl:text-[15px] 2xl:text-[16px]',
      extra,
    )

  const tdClass = (extra?: string) =>
    cn(
      'border-r border-muted last:border-r-0',
      isCalcio ? 'p-2' : 'px-1 py-0.5 lg:px-2 lg:pt-[7px] lg:pb-[6px]',
      extra,
    )

  const getItemSaldo = (item: (typeof items)[number]) =>
    item.saldo !== undefined
      ? parseFloat(item.saldo)
      : parseFloat(item.amount_won || '0') - parseFloat(item.amount || '0')

  const totalSaldo = items.reduce(
    (acc, item) => acc + Math.abs(getItemSaldo(item)),
    0,
  )
  const winningSaldo = items.reduce((acc, item) => {
    if (item.status === 4 || item.status === 6)
      return acc + Math.abs(getItemSaldo(item))
    return acc
  }, 0)
  const netSaldo = totalSaldo - winningSaldo

  const totalBorder = '0.5px solid rgba(255,255,255,0.4)'
  const totalCellStyle = { border: totalBorder }
  const totalCellClass = (extra?: string) =>
    cn(
      'bg-secondary text-center align-middle',
      isCalcio
        ? 'px-3 py-2 text-[14px]'
        : 'px-1 py-1 text-[9px] lg:px-3 lg:text-[17px] relative bottom-[1px]',
      fullWidth && 'lg:text-[14px] xl:text-[16px] 2xl:text-[17px]',
      extra,
    )

  return (
    <div
      className={cn(
        'fixed left-0 right-0 z-50 flex flex-col bg-accent text-accent-foreground',
        isCalcio || fullWidth ? 'top-[60px]' : 'top-[64px]',
        !isCalcio && 'bottom-0',
      )}
    >
      {/* Header Bar */}
      <div
        className={cn(
          'relative flex items-center justify-center bg-secondary text-accent-foreground',
          isCalcio ? 'h-16' : 'h-10 shrink-0 lg:h-[56px]',
        )}
        style={{ borderLeft: sideBorder }}
      >
        {onBack && (
          <button
            type="button"
            aria-label={t('close')}
            title={t('close')}
            onClick={onBack}
            className="absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center text-accent-foreground transition-opacity hover:opacity-75"
          >
            <X className="size-6" />
          </button>
        )}
        <h2
          className={cn(
            'font-bold uppercase',
            isCalcio
              ? 'text-[20px]'
              : 'relative bottom-[1px] text-[12px] lg:text-[16px]',
          )}
        >
          {t('ticket_list')}
        </h2>
        {/* web, telefono: "Ricarica" sta qui (a sinistra, a destra c'è la X di
            chiusura), i filtri occupano la riga sotto */}
        {fullWidth && (
          <button
            type="button"
            aria-label={t('reload')}
            title={t('reload')}
            onClick={fetchTickets}
            className="absolute left-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center text-accent-foreground transition-opacity hover:opacity-75 lg:hidden"
          >
            <RotateCw className={cn('size-5', loading && 'animate-spin')} />
          </button>
        )}
      </div>

      {/* Filter Bar */}
      {isCalcio ? (
        <div
          className="flex flex-col items-center gap-4 px-4 pb-8 pt-10"
          style={{ borderLeft: sideBorder }}
        >
          <div className="flex items-center gap-8">
            {/* Data - calcio */}
            <div className="mr-20 flex flex-row items-center gap-2 bg-badge text-background">
              {dateRangeButton('h-[38px] w-[209px] justify-center text-[15px]')}
            </div>

            {/* Terminale - calcio (non nel virtual) */}
            {!fullWidth && (
              <div className="mr-20 flex flex-row items-center gap-2 bg-badge text-background">
                <Select
                  value={terminal}
                  onValueChange={(v) => setTerminal(v || 'all')}
                >
                  <SelectTrigger className="h-[38px] w-[149px] bg-background pl-[15px] pr-[12px] text-[15px] text-foreground">
                    <SelectValue placeholder={t('terminal')} />
                  </SelectTrigger>
                  <SelectContent className="bg-white p-0 text-[13px] uppercase">
                    <SelectItem value="all">{t('all')}</SelectItem>
                    {availableTerminals.map((tid) => (
                      <SelectItem key={tid} value={tid}>
                        {tid}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Stato - calcio */}
            <div className="mr-20 flex flex-row items-center gap-2 bg-badge text-background">
              <Select
                value={statusSelectValue}
                onValueChange={handleStatusChange}
              >
                <SelectTrigger className="h-[38px] w-[149px] bg-background pl-[15px] pr-[12px] text-[15px] text-foreground">
                  <SelectValue placeholder={t('status')} />
                </SelectTrigger>
                <SelectContent className="bg-white p-0 text-[13px] uppercase">
                  <SelectItem value="all">{t('all')}</SelectItem>
                  <SelectItem value="active">{t('active')}</SelectItem>
                  <SelectItem value="won">{t('won')}</SelectItem>
                  <SelectItem value="lost">{t('lost')}</SelectItem>
                  <SelectItem value="cancelled">{t('cancelled')}</SelectItem>
                  <SelectItem value="paid">{t('paid')}</SelectItem>
                  <SelectItem value="unpaid">{t('unpaid')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Disciplina - calcio */}
            <div className="mr-20 flex flex-row items-center gap-2 bg-badge text-background">
              <Select
                value={discipline}
                onValueChange={(v) => setDiscipline(v || 'all')}
              >
                <SelectTrigger className="h-[38px] w-[149px] bg-background pl-[15px] pr-[12px] text-[15px] text-foreground">
                  <SelectValue placeholder={t('discipline')} />
                </SelectTrigger>
                <SelectContent className="bg-white p-0 text-[13px] uppercase">
                  <SelectItem value="all">{t('all')}</SelectItem>
                  <SelectItem value="dogs">{t('dog_racing')}</SelectItem>
                  <SelectItem value="horses">{t('horse_racing')}</SelectItem>
                  <SelectItem value="real">
                    {t('dog_racing')} / {t('horse_racing')}
                  </SelectItem>
                  <SelectItem value="roulette">{t('roulette')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              onClick={fetchTickets}
              aria-busy={loading}
              className={cn(
                'text-bold w-[80px] bg-tertiary text-[14px] text-tertiary-foreground',
                loading && 'opacity-70',
              )}
            >
              {loading ? (
                <LoaderCircle
                  aria-label={t('loading')}
                  className="size-5 animate-spin"
                />
              ) : (
                t('reload')
              )}
            </Button>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            'flex h-[89px] shrink-0 justify-center bg-secondary pb-3 lg:h-[95px] lg:pb-5',
            fullWidth && 'h-auto px-2 pb-2 lg:h-[95px] lg:px-0 lg:pb-5',
          )}
          style={{ borderLeft: sideBorder }}
        >
          <div
            className={cn(
              'relative left-[60px] flex flex-wrap items-end space-x-5 uppercase lg:bottom-[3px] lg:space-x-4',
              fullWidth &&
                'left-0 grid w-full grid-cols-2 gap-2 space-x-0 lg:flex lg:w-auto lg:flex-nowrap lg:gap-0 lg:space-x-4',
            )}
          >
            {/* Data - standard */}
            <div className="flex flex-col">
              <span className={filterLabelClass}>{t('date', 'DATA')}</span>
              <div className="flex flex-row items-center space-x-1 bg-accent text-background lg:space-x-2">
                {dateRangeButton(
                  cn(
                    'h-[38px] w-[149px] justify-center text-[15px] lg:h-[44px] lg:w-[286px] uppercase',
                    webFilterWidth,
                  ),
                )}
              </div>
            </div>

            {/* Disciplina - standard */}
            <div className="flex flex-col">
              <span className={filterLabelClass}>{t('discipline')}</span>
              <div className="flex flex-row items-center space-x-1 bg-accent text-background lg:space-x-2">
                <Select
                  value={discipline}
                  onValueChange={(v) => setDiscipline(v || 'all')}
                >
                  <SelectTrigger
                    className={cn(
                      'h-[38px] w-[84px] bg-background pl-[15px] pr-[12px] text-[15px] uppercase text-foreground lg:h-[44px] lg:w-[286px]',
                      webFilterWidth,
                    )}
                  >
                    <SelectValue placeholder={t('discipline')} />
                  </SelectTrigger>
                  <SelectContent className="bg-white p-0 text-[13px] uppercase">
                    <SelectItem value="all">{t('all')}</SelectItem>
                    <SelectItem value="dogs">{t('dog_racing')}</SelectItem>
                    <SelectItem value="horses">{t('horse_racing')}</SelectItem>
                    <SelectItem value="real">
                      {t('dog_racing')} / {t('horse_racing')}
                    </SelectItem>
                    <SelectItem value="roulette">{t('roulette')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Terminale - standard  (non nel virtual) */}
            {!fullWidth && (
              <div className="flex flex-col">
                <span className={filterLabelClass}>{t('terminal')}</span>
                <div className="flex flex-row items-center space-x-1 bg-accent text-background lg:space-x-2">
                  <Select
                    value={terminal}
                    onValueChange={(v) => setTerminal(v || 'all')}
                  >
                    <SelectTrigger
                      className={cn(
                        'h-[38px] w-[84px] bg-background pl-[15px] pr-[12px] text-[15px] uppercase text-foreground lg:h-[44px] lg:w-[286px]',
                        webFilterWidth,
                      )}
                    >
                      <SelectValue placeholder={t('terminal')} />
                    </SelectTrigger>
                    <SelectContent className="bg-white p-0 text-[13px] uppercase">
                      <SelectItem value="all">{t('all')}</SelectItem>
                      {availableTerminals.map((tid) => (
                        <SelectItem key={tid} value={tid}>
                          {tid}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {/* Stato - standard */}
            <div className="flex flex-col">
              <span className={filterLabelClass}>{t('status')}</span>
              <div className="flex flex-row items-center space-x-1 bg-accent text-background lg:space-x-2">
                <Select
                  value={statusSelectValue}
                  onValueChange={handleStatusChange}
                >
                  <SelectTrigger
                    className={cn(
                      'h-[38px] w-[79px] bg-background pl-[15px] pr-[12px] text-[15px] uppercase text-foreground lg:h-[44px] lg:w-[286px]',
                      webFilterWidth,
                    )}
                  >
                    <SelectValue placeholder={t('status')} />
                  </SelectTrigger>
                  <SelectContent className="bg-white p-0 text-[13px] uppercase">
                    <SelectItem value="all">{t('all')}</SelectItem>
                    <SelectItem value="active">{t('active')}</SelectItem>
                    <SelectItem value="won">{t('won')}</SelectItem>
                    <SelectItem value="lost">{t('lost')}</SelectItem>
                    <SelectItem value="cancelled">{t('cancelled')}</SelectItem>
                    <SelectItem value="paid">{t('paid')}</SelectItem>
                    <SelectItem value="unpaid">{t('unpaid')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button
              onClick={fetchTickets}
              aria-busy={loading}
              className={cn(
                'text-bold relative left-2 h-7 w-[60px] bg-tertiary text-[10px] uppercase text-tertiary-foreground lg:h-[42px] lg:w-[106px] lg:text-[15px]',
                fullWidth && 'hidden lg:inline-flex',
                loading && 'opacity-70',
              )}
            >
              {loading ? (
                <LoaderCircle
                  aria-label={t('loading')}
                  className="size-4 animate-spin lg:size-5"
                />
              ) : (
                t('reload')
              )}
            </Button>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────
          Tabella dati + riga TOTALI nello STESSO contenitore di scroll.
          Questo è l'unico modo per garantire allineamento perfetto delle colonne:
          entrambe le tabelle condividono esattamente la stessa larghezza effettiva
          (larghezza contenitore − larghezza eventuale scrollbar), senza bisogno
          di sincronizzare percentuali o pixel. La riga TOTALI è sticky bottom-0
          quindi rimane sempre visibile durante lo scroll.
          ──────────────────────────────────────────────────────────────────────── */}
      {fullWidth && (
        <div className="flex min-h-0 flex-1 flex-col bg-white text-black lg:hidden">
          <ul className="thin-scrollbar min-h-0 flex-1 divide-y divide-gray-200 overflow-y-auto">
            {loading ? (
              <li className="p-8">
                <LoadingIndicator label={t('loading')} />
              </li>
            ) : items.length === 0 ? (
              <li className="p-8 text-center text-gray-400">
                {t('no_tickets_found')}
              </li>
            ) : (
              items.map((item) => {
                const date = parseTicketTime(item.time)
                const statusInfo = getStatusDisplay(item.status)
                const lostBalance = item.status === 4 || item.status === 6
                return (
                  <li key={item.ticket_id}>
                    {/* tutta la scheda apre il dettaglio */}
                    <button
                      type="button"
                      onClick={() => handleDetailsClick(item)}
                      onPointerEnter={() => prefetchDetail(item.ticket_id)}
                      onPointerDown={() => prefetchDetail(item.ticket_id)}
                      onFocus={() => prefetchDetail(item.ticket_id)}
                      className="flex w-full items-center gap-3 px-3 py-3 text-left active:bg-gray-100"
                    >
                      <span
                        className={cn(
                          'w-1 self-stretch rounded-full',
                          statusInfo.colorClass,
                        )}
                      />
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[15px] font-bold">
                            #{item.ticket_id}
                          </span>
                          <span className="shrink-0 text-[12px] tabular-nums text-gray-500">
                            {format(date, 'dd/MM/yy HH:mm')}
                          </span>
                        </span>
                        <span className="flex items-center justify-between gap-2 text-[12px] text-gray-600">
                          <span className="truncate">
                            {getDisciplineLabel(item.ticket_id)}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5 font-semibold uppercase">
                            {t(statusInfo.translationKey)}
                            <span
                              className={cn(
                                'size-2.5 rounded-sm',
                                statusInfo.colorClass,
                              )}
                            />
                          </span>
                        </span>
                        <span className="grid grid-cols-3 gap-2 text-[11px] uppercase text-gray-500">
                          <span>
                            {t('staked_amount')}
                            <span className="block text-[14px] font-semibold normal-case tabular-nums text-black">
                              {formatCurrency(item.amount, currencySymbol)}
                            </span>
                          </span>
                          <span>
                            {t('won')}
                            <span className="block text-[14px] font-semibold normal-case tabular-nums text-black">
                              {formatCurrency(item.amount_won, currencySymbol)}
                            </span>
                          </span>
                          <span className="text-right">
                            {t('balance')}
                            <span
                              className={cn(
                                'block text-[14px] font-semibold normal-case tabular-nums text-black',
                                lostBalance && 'text-ticket-lost',
                              )}
                            >
                              {formatCurrency(
                                Math.abs(getItemSaldo(item)),
                                currencySymbol,
                              )}
                            </span>
                          </span>
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-gray-400" />
                    </button>
                  </li>
                )
              })
            )}
          </ul>
          {/* totali in una riga */}
          <div className="grid shrink-0 grid-cols-[auto_1fr_1fr_1fr] items-center gap-2 bg-secondary px-3 py-2 text-[11px] uppercase text-white">
            <span className="font-bold">{t('totals')}</span>
            <span className="text-center">
              {t('staked_amount')}
              <span className="block text-[13px] font-semibold tabular-nums">
                {formatCurrency(info?.grandtotal?.in ?? 0, currencySymbol)}
              </span>
            </span>
            <span className="text-center">
              {t('won')}
              <span className="block text-[13px] font-semibold tabular-nums">
                {formatCurrency(
                  info?.grandtotal?.out ?? '0.00',
                  currencySymbol,
                )}
              </span>
            </span>
            <span className="text-right">
              {t('balance')}
              <span className="block text-[13px] font-semibold tabular-nums">
                {formatCurrency(netSaldo, currencySymbol)}
              </span>
            </span>
          </div>
        </div>
      )}

      <div
        ref={scrollAreaRef}
        className={cn(
          'flex flex-1 flex-col bg-white text-black',
          // web: la tabella scorre (intestazione e totali restano fissi)
          fullWidth
            ? 'thin-scrollbar min-h-0 overflow-y-auto'
            : 'overflow-y-hidden',
          webDesktopOnly,
        )}
      >
        {/* Tabella dati — flex-1 per occupare lo spazio residuo quando ci sono poche righe */}
        <div className="flex-1" ref={tableWrapperRef}>
          <table
            className={cn(
              'h-full w-full table-fixed border-collapse',
              isCalcio ? 'text-[12px]' : '',
            )}
          >
            <colgroup>
              {/* colonne: ticket_id, data/ora, terminale, prodotto, puntata, vinto, stato, saldo, bottone */}
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.12%' }} />
            </colgroup>
            <thead
              className={cn(
                'bg-secondary text-white',
                isCalcio ? '' : 'sticky top-0 z-10',
              )}
            >
              <tr>
                <th className={thClass()}>{t('ticket_id')}</th>
                <th className={thClass()}>{t('date_n_time')}</th>
                <th className={thClass()}>{t('terminal')}</th>
                <th className={thClass()}>{t('product')}</th>
                <th className={thClass()}>{t('staked_amount')}</th>
                <th className={thClass()}>{t('won')}</th>
                <th className={thClass()}>{t('ticket_status')}</th>
                <th className={thClass()}>{t('balance')}</th>
                <th className={thClass()}></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-8">
                    <LoadingIndicator label={t('loading')} />
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-gray-400">
                    {t('no_tickets_found')}
                  </td>
                </tr>
              ) : (
                <>
                  {items.map((item) => {
                    const date = parseTicketTime(item.time)
                    const statusInfo = getStatusDisplay(item.status)
                    return (
                      <tr
                        key={item.ticket_id}
                        className={cn(
                          'border-b text-center',
                          isCalcio
                            ? 'text-[16px]'
                            : 'text-[12px] lg:text-[15px]',
                        )}
                      >
                        <td className={tdClass()}>{item.ticket_id}</td>
                        <td className={tdClass()}>
                          {format(date, 'dd/MM/yy')} -{' '}
                          {format(date, 'HH:mm:ss')}
                        </td>
                        <td className={tdClass()}>{item.terminal_id}</td>
                        <td className={tdClass()}>
                          {getDisciplineLabel(item.ticket_id)}
                        </td>
                        <td className={tdClass()}>
                          {formatCurrency(item.amount, currencySymbol)}
                        </td>
                        <td className={tdClass()}>
                          {formatCurrency(item.amount_won, currencySymbol)}
                        </td>
                        <td className={tdClass()}>
                          <div
                            className={cn(
                              'flex items-center justify-center',
                              isCalcio ? 'gap-2' : 'space-x-1 lg:space-x-2',
                            )}
                          >
                            <span
                              className={cn(
                                'font-medium',
                                isCalcio ? 'text-[16px]' : '',
                              )}
                            >
                              {t(statusInfo.translationKey)}
                            </span>
                            <div
                              className={cn(
                                isCalcio
                                  ? 'h-3 w-3 rounded-sm'
                                  : 'h-2 w-2 rounded-sm lg:h-3 lg:w-3',
                                statusInfo.colorClass,
                              )}
                            />
                          </div>
                        </td>
                        <td className={tdClass()}>
                          <span
                            className={cn(
                              'font-medium tabular-nums',
                              item.status === 4 || item.status === 6
                                ? 'text-ticket-lost'
                                : '',
                            )}
                          >
                            {formatCurrency(
                              Math.abs(getItemSaldo(item)),
                              currencySymbol,
                            )}
                          </span>
                        </td>
                        <td className={tdClass()}>
                          <Button
                            onClick={() => handleDetailsClick(item)}
                            onPointerEnter={() =>
                              prefetchDetail(item.ticket_id)
                            }
                            onPointerDown={() => prefetchDetail(item.ticket_id)}
                            onFocus={() => prefetchDetail(item.ticket_id)}
                            className={cn(
                              'bg-tertiary text-tertiary-foreground',
                              isCalcio
                                ? 'h-8 w-20 text-[16px]'
                                : 'h-6 w-14 text-[10px] uppercase lg:h-8 lg:w-[106px] lg:text-[15px]',
                            )}
                          >
                            {t('details')}
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                  {Array.from({ length: fillerCount }).map((_, rowIdx) => (
                    <tr
                      key={`filler-${rowIdx}`}
                      className="border-b"
                      style={rowHeight > 0 ? { height: rowHeight } : undefined}
                    >
                      {Array.from({ length: 9 }).map((_, i) => (
                        <td key={i} className={tdClass()} />
                      ))}
                    </tr>
                  ))}
                  {/* Spacer invisibile: assorbe lo spazio residuo senza stirare le righe dati */}
                  <tr className="h-full">
                    {Array.from({ length: 9 }).map((_, i) => (
                      <td key={i} />
                    ))}
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Riga TOTALI — sticky bottom-0 nello stesso contenitore scroll.
            Stessa larghezza effettiva della tabella dati → colonne sempre allineate. */}
        <div
          data-ticket-totals
          className="sticky bottom-0 shrink-0 bg-secondary uppercase text-white"
          style={{ borderLeft: sideBorder }}
        >
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.11%' }} />
              <col style={{ width: '11.12%' }} />
            </colgroup>
            <tbody>
              <tr className="h-[49px]">
                <td colSpan={2} className="bg-secondary px-3 align-middle"></td>
                <td style={totalCellStyle} className={totalCellClass()} />
                <td
                  style={totalCellStyle}
                  className={totalCellClass('font-bold')}
                >
                  {t('totals')}
                </td>
                <td style={totalCellStyle} className={totalCellClass()}>
                  {formatCurrency(info?.grandtotal?.in ?? 0, currencySymbol)}
                </td>
                <td style={totalCellStyle} className={totalCellClass()}>
                  {formatCurrency(
                    info?.grandtotal?.out ?? '0.00',
                    currencySymbol,
                  )}
                </td>
                <td style={totalCellStyle} className={totalCellClass()} />
                <td
                  style={{
                    ...totalCellStyle,
                    backgroundColor:
                      'color-mix(in srgb, hsl(var(--secondary)) 90%, white)',
                  }}
                  className={totalCellClass()}
                >
                  {formatCurrency(netSaldo, currencySymbol)}
                </td>
                <td style={totalCellStyle} className={totalCellClass()} />
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Barra paginazione — fuori dal contenitore scroll, sempre in fondo alla pagina */}
      <div
        className="relative h-[59px] shrink-0 bg-secondary"
        style={{ borderLeft: sideBorder }}
      >
        <div
          className={cn(
            'relative top-[21px] ml-[24px] flex flex-row space-x-3',
            webDesktopOnly,
          )}
        >
          <div className="flex items-center space-x-2">
            <span
              className={cn(
                'text-white',
                isCalcio
                  ? 'text-[11px]'
                  : 'text-[9px] uppercase lg:text-[12px]',
              )}
            >
              {t('collected')}
            </span>
            <div className="h-4 w-4 rounded-sm bg-ticket-won" />
          </div>
          <div className="flex items-center space-x-2">
            <span
              className={cn(
                'text-white',
                isCalcio
                  ? 'text-[11px]'
                  : 'text-[9px] uppercase lg:text-[12px]',
              )}
            >
              {t('not_collected')}
            </span>
            <div className="h-4 w-4 rounded-sm bg-notCollected" />
          </div>
          <div className="flex items-center space-x-2">
            <span
              className={cn(
                'text-white',
                isCalcio
                  ? 'text-[11px]'
                  : 'text-[9px] uppercase lg:text-[12px]',
              )}
            >
              {t('cancelled')}
            </span>
            <div className="h-4 w-4 rounded-sm bg-ticket-lost" />
          </div>
        </div>
        <div
          className={cn(
            'absolute bottom-[7px] right-4 flex items-center space-x-3 bg-secondary px-2 py-1',
            fullWidth && 'max-lg:left-0 max-lg:right-0 max-lg:justify-center',
          )}
        >
          <Pagination className="w-auto">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  href="#"
                  onClick={(e) => {
                    e.preventDefault()
                    if (currentPage > 1) setCurrentPage(currentPage - 1)
                  }}
                />
              </PaginationItem>
              {Array.from({ length: Math.min(5, totalPages) }).map((_, i) => {
                let pageNum: number
                if (totalPages <= 5) pageNum = i + 1
                else if (currentPage <= 3) pageNum = i + 1
                else if (currentPage >= totalPages - 2)
                  pageNum = totalPages - 4 + i
                else pageNum = currentPage - 2 + i
                return (
                  <PaginationItem key={pageNum}>
                    <PaginationLink
                      href="#"
                      isActive={pageNum === currentPage}
                      onClick={(e) => {
                        e.preventDefault()
                        setCurrentPage(pageNum)
                      }}
                    >
                      {pageNum}
                    </PaginationLink>
                  </PaginationItem>
                )
              })}
              <PaginationItem>
                <PaginationNext
                  href="#"
                  onClick={(e) => {
                    e.preventDefault()
                    if (currentPage < totalPages)
                      setCurrentPage(currentPage + 1)
                  }}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
          <Select value={pageSize} onValueChange={setPageSize}>
            <SelectTrigger
              className={cn(
                'bg-background text-foreground',
                isCalcio
                  ? 'h-8 w-[80px] text-[12px]'
                  : 'h-7 w-[55px] text-[10px] lg:h-9 lg:w-[80px] lg:text-[12px]',
              )}
            >
              <SelectValue placeholder="Dim." />
            </SelectTrigger>
            <SelectContent className="bg-white p-0">
              <SelectItem value="15">15</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <DetailDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        ticketId={selectedTicketId}
        ticketCandidates={selectedTicketCandidates}
        terminalId={selectedTerminalId ?? undefined}
      />
    </div>
  )
}
