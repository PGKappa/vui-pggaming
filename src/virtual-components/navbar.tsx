import { RootContext } from '@/virtual-contexts/root-context'
import { Discipline } from '@/virtual-lib/types'
import { cn } from '@/virtual-lib/utils'
import { t } from 'i18next'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useNow } from '@/virtual-lib/use-clock'
import { Suspense, useContext, useMemo } from 'react'

// Conto alla rovescia (MM:SS) verso l'evento più vicino della disciplina,
// nello stesso formato del carosello eventi (useTimeLeft)
function formatTimeLeft(ms: number) {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function NextEventTimer({ discipline }: { discipline: Discipline }) {
  const { upcomingEvents, upcomingRounds } = useContext(RootContext)
  const now = useNow()

  // orari di partenza ordinati: ricalcolati solo quando cambia il feed, non
  // a ogni secondo
  const startTimes = useMemo(() => {
    const times =
      discipline === Discipline.FOOTBALL
        ? (upcomingRounds ?? []).map((round) =>
            new Date(round.mag_event?.[0]?.startTime ?? NaN).getTime(),
          )
        : (upcomingEvents ?? [])
            .filter((event) => event.discipline === discipline)
            .map((event) => new Date(event.time).getTime())
    return times.filter((time) => Number.isFinite(time)).sort((a, b) => a - b)
  }, [discipline, upcomingEvents, upcomingRounds])

  const next = startTimes.find((time) => time > now)
  const timeLeft = next !== undefined ? formatTimeLeft(next - now) : undefined

  if (!timeLeft) return null

  return (
    <span className="bg-white px-1 py-0.5 text-center text-[0.625rem] font-bold tabular-nums leading-tight text-black md:min-w-[3.5rem] md:px-2 md:py-1 md:text-sm">
      {timeLeft}
    </span>
  )
}

function NavbarContent() {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const initCode = searchParams.get('init_code')
  const skin = searchParams.get('skin') || 'default'
  const operator = searchParams.get('operator') || searchParams.get('partner')

  const queryParams = new URLSearchParams()
  if (initCode) queryParams.set('init_code', initCode)
  if (skin) queryParams.set('skin', skin)
  if (operator) queryParams.set('operator', operator)
  const betTemplate = searchParams.get('bet')
  if (betTemplate) queryParams.set('bet', betTemplate)
  const queryString = queryParams.toString() ? `?${queryParams.toString()}` : ''

  // confronto esatto sul percorso: '/virtual/dogs' non deve risultare attivo
  // su '/virtual/dogs8'
  const isActive = (path: string) => {
    const current = pathname.replace(/\/+$/, '')
    return current === path || current.startsWith(`${path}/`)
  }

  const tabClass = (path: string) =>
    cn(
      // mobile: solo icona + numero (6/8) con il timer a destra, senza il nome
      'flex h-11 min-w-0 flex-1 flex-row items-center justify-center gap-1 rounded-sm px-1 text-center text-[0.625rem] font-semibold uppercase leading-tight transition-colors md:gap-2 md:px-3 md:text-sm md:tracking-wide',
      isActive(path)
        ? 'bg-tertiary text-tertiary-foreground shadow-sm'
        : 'text-navbarBg-foreground/85 hover:bg-white/10 hover:text-navbarBg-foreground',
    )

  return (
    <nav className="flex w-full flex-row gap-1 bg-navbarBg p-2 md:gap-2">
      <Link
        href={`/virtual/dogs${queryString}`}
        className={tabClass('/virtual/dogs')}
        prefetch={false}
      >
        <span className="flex items-center gap-1 md:contents">
          <Image
            src="/virtual-icons/dog.png"
            alt="Dogs"
            width={60}
            height={33}
            className="size-6 object-contain md:size-7"
            priority
          />
          <span className="text-sm font-bold md:hidden">6</span>
        </span>
        <span className="hidden md:inline">{t('dog6_racing')}</span>
        {/* il timer serve solo sulle discipline non selezionate */}
        {!isActive('/virtual/dogs') && (
          <NextEventTimer discipline={Discipline.DOGS} />
        )}
      </Link>

      <Link
        href={`/virtual/dogs8${queryString}`}
        className={tabClass('/virtual/dogs8')}
        prefetch={false}
      >
        <span className="flex items-center gap-1 md:contents">
          <Image
            src="/virtual-icons/dog.png"
            alt="Dogs 8"
            width={60}
            height={33}
            className="size-6 object-contain md:size-7"
          />
          <span className="text-sm font-bold md:hidden">8</span>
        </span>
        <span className="hidden md:inline">{t('dog8_racing')}</span>
        {/* il timer serve solo sulle discipline non selezionate */}
        {!isActive('/virtual/dogs8') && (
          <NextEventTimer discipline={Discipline.DOGS8} />
        )}
      </Link>

      <Link
        href={`/virtual/horses${queryString}`}
        className={tabClass('/virtual/horses')}
        prefetch={false}
      >
        <span className="flex items-center gap-1 md:contents">
          <Image
            src="/virtual-icons/horse.png"
            alt="Horses"
            width={60}
            height={36}
            className="size-6 object-contain md:size-7"
            priority
          />
          <span className="text-sm font-bold md:hidden">6</span>
        </span>
        <span className="hidden md:inline">{t('horse6_racing')}</span>
        {/* il timer serve solo sulle discipline non selezionate */}
        {!isActive('/virtual/horses') && (
          <NextEventTimer discipline={Discipline.HORSES} />
        )}
      </Link>

      <Link
        href={`/virtual/calcio${queryString}`}
        className={tabClass('/virtual/calcio')}
        prefetch={false}
      >
        <Image
          src="/virtual-icons/soccer.png"
          alt="Calcio"
          width={42}
          height={42}
          className="size-6 object-contain brightness-0 invert md:size-7"
        />
        <span className="hidden md:inline">{t('football')}</span>
        {/* il timer serve solo sulle discipline non selezionate */}
        {!isActive('/virtual/calcio') && (
          <NextEventTimer discipline={Discipline.FOOTBALL} />
        )}
      </Link>
    </nav>
  )
}

export default function Navbar() {
  return (
    <Suspense
      fallback={
        <nav className="flex w-full flex-row gap-2 bg-navbarBg p-2 text-navbarBg-foreground">
          <div className="flex h-11 w-full flex-row items-center justify-center gap-2 px-2">
            <div className="h-5 w-10 animate-pulse bg-white/20" />
            <span className="text-sm font-semibold uppercase">
              {t('dog6_racing')}
            </span>
          </div>
          <div className="flex h-11 w-full flex-row items-center justify-center gap-2 px-2">
            <div className="h-5 w-10 animate-pulse bg-white/20" />
            <span className="text-sm font-semibold uppercase">
              {t('dog8_racing')}
            </span>
          </div>
          <div className="flex h-11 w-full flex-row items-center justify-center gap-2 px-2">
            <div className="h-6 w-10 animate-pulse bg-white/20" />
            <span className="text-sm font-semibold uppercase">
              {t('horse6_racing')}
            </span>
          </div>
          <div className="flex h-11 w-full flex-row items-center justify-center gap-2 px-2">
            <div className="h-6 w-10 animate-pulse bg-white/20" />
            <span className="text-sm font-semibold uppercase">
              {t('football')}
            </span>
          </div>
        </nav>
      }
    >
      <NavbarContent />
    </Suspense>
  )
}
