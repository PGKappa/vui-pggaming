'use client'
// Tavolo verticale della roulette, portato dalla skin /mobile/ di pg-roulette
// (costruisciTavolo e costruisciZone in public/mobile/js/app.js): zeri in
// alto, 12 righe da tre numeri, dozzine e metà ai lati, metà + colore, poi
// chances semplici e sestine A-F. Sopra i numeri, zone sottili per cavallo,
// terzina, carré e sestina.

import { RouletteVariant } from '@/virtual-lib/channels'
import {
  Bet,
  colorOf,
  DOUBLE_ZERO,
  dozenBet,
  insideBet,
  labelOf,
  range,
  SECTORS,
  simpleBet,
} from '@/virtual-lib/roulette'
import { cn } from '@/virtual-lib/utils'
import { t } from 'i18next'
import { CSSProperties, memo, ReactNode } from 'react'

const COLOR_CLASS = { red: 'rosso', black: 'nero', green: 'verde' } as const

/** Fiche che rappresenta un importo, come le fiches del rack. */
export const CHIPS = [
  { value: 10, cls: 'c10' },
  { value: 5, cls: 'c5' },
  { value: 4, cls: 'c4' },
  { value: 2, cls: 'c2' },
  { value: 1, cls: 'c1' },
] as const
export const chipClassFor = (amount: number) =>
  (CHIPS.find((c) => amount >= c.value) ?? CHIPS[CHIPS.length - 1]).cls
export const shortAmount = (amount: number) =>
  Number.isInteger(amount)
    ? String(amount)
    : amount.toFixed(2).replace(/0$/, '').replace('.', ',')

type Zone = {
  bet: Bet
  x: number
  y: number
  cls: string
  anchorRight?: boolean
}

/** Zone fra le caselle: posizioni in % del riquadro dei numeri. */
function buildZones(): Zone[] {
  const numberAt = (row: number, col: number) => (row - 1) * 3 + col
  const stepX = 100 / 3
  const stepY = 100 / 12
  const zones: Zone[] = []
  for (let row = 1; row <= 12; row++) {
    const centerY = (row - 0.5) * stepY
    // cavallo dentro la riga (1-2, 2-3)
    for (let col = 1; col <= 2; col++) {
      zones.push({
        bet: insideBet('split', [numberAt(row, col), numberAt(row, col + 1)]),
        x: col * stepX,
        y: centerY,
        cls: 'verticale-sottile',
      })
    }
    // terzina: estremo destro della riga
    zones.push({
      bet: insideBet('street', [
        numberAt(row, 1),
        numberAt(row, 2),
        numberAt(row, 3),
      ]),
      x: 100,
      y: centerY,
      cls: 'verticale-sottile bordo',
      anchorRight: true,
    })
    if (row === 12) break
    const edgeY = row * stepY
    // cavallo fra due righe (1-4, 2-5, 3-6)
    for (let col = 1; col <= 3; col++) {
      zones.push({
        bet: insideBet('split', [numberAt(row, col), numberAt(row + 1, col)]),
        x: (col - 0.5) * stepX,
        y: edgeY,
        cls: 'orizzontale-sottile',
      })
    }
    // carré: incroci interni
    for (let col = 1; col <= 2; col++) {
      zones.push({
        bet: insideBet('corner', [
          numberAt(row, col),
          numberAt(row, col + 1),
          numberAt(row + 1, col),
          numberAt(row + 1, col + 1),
        ]),
        x: col * stepX,
        y: edgeY,
        cls: 'incrocio',
      })
    }
    // sestina: due righe, all'estremo destro
    const first = numberAt(row, 1)
    zones.push({
      bet: insideBet('sixline', range(first, first + 5)),
      x: 100,
      y: edgeY,
      cls: 'incrocio bordo',
      anchorRight: true,
    })
  }
  return zones
}
const ZONES = buildZones()

function RouletteTable({
  variant,
  chips,
  locked,
  lastPocket,
  winPocket,
  counts,
  onPlace,
}: {
  variant: RouletteVariant
  /** importo puntato per chiave */
  chips: Record<string, number>
  /** puntate chiuse */
  locked?: boolean
  /** ultimo numero estratto, cerchiato fino al giro dopo */
  lastPocket?: number
  /** numero appena uscito, lampeggiante */
  winPocket?: number
  /** uscite per casella nelle ultime estrazioni */
  counts?: Map<number, number>
  onPlace: (bet: Bet) => void
}) {
  const cell = ({
    bet,
    className,
    style,
    children,
  }: {
    bet: Bet
    className: string
    style?: CSSProperties
    children: ReactNode
  }) => {
    const amount = chips[bet.key] ?? 0
    const total = counts
      ? bet.pockets.reduce((sum, p) => sum + (counts.get(p) ?? 0), 0)
      : 0
    const single = bet.market === 'straight' ? bet.pockets[0] : undefined
    return (
      <button
        key={bet.key}
        type="button"
        data-key={bet.key}
        aria-label={`${bet.market} ${bet.selection}`}
        className={cn(
          'cella',
          className,
          single !== undefined && single === lastPocket && 'ultimo',
          single !== undefined && single === winPocket && 'vincente',
        )}
        style={style}
        onClick={() => !locked && onPlace(bet)}
      >
        {children}
        {total > 0 && !className.includes('zona') && (
          <em className="conteggio">{total}</em>
        )}
        {amount > 0 && (
          <span className={cn('posata', chipClassFor(amount))}>
            {shortAmount(amount)}
          </span>
        )}
      </button>
    )
  }

  const zeros = variant === 'american' ? [0, DOUBLE_ZERO] : [0]

  return (
    <section className={cn('tavolo', locked && 'chiuso')}>
      <div className="griglia">
        <div className="zeri">
          {zeros.map((n) =>
            cell({
              bet: insideBet('straight', [n]),
              className: 'verde',
              children: labelOf(n),
            }),
          )}
        </div>

        <div className="numeri">
          {range(1, 36).map((n) =>
            cell({
              bet: insideBet('straight', [n]),
              className: COLOR_CLASS[colorOf(n)],
              children: n,
            }),
          )}
          {ZONES.map((zone) =>
            cell({
              bet: zone.bet,
              className: `zona ${zone.cls}`,
              style: {
                left: `${zone.x}%`,
                top: `${zone.y}%`,
                transform: zone.anchorRight
                  ? 'translate(-100%, -50%)'
                  : 'translate(-50%, -50%)',
              },
              children: null,
            }),
          )}
        </div>

        {([1, 2, 3] as const).map((k, i) =>
          cell({
            bet: dozenBet(k),
            className: 'esterna verticale dozzina piccola',
            style: { gridRow: `${2 + i * 4} / span 4` },
            children: `${12 * k - 11}-${12 * k}`,
          }),
        )}

        {cell({
          bet: simpleBet('low'),
          className: 'esterna verticale meta piccola',
          style: { gridRow: '2 / span 6' },
          children: '1-18',
        })}
        {cell({
          bet: simpleBet('high'),
          className: 'esterna verticale meta piccola',
          style: { gridRow: '8 / span 6' },
          children: '19-36',
        })}

        {(
          [
            ['low_red', 'rosso', 2],
            ['low_black', 'nero', 5],
            ['high_red', 'rosso', 8],
            ['high_black', 'nero', 11],
          ] as const
        ).map(([market, cls, row]) =>
          cell({
            bet: simpleBet(market),
            className: `verticale combo piccola ${cls}`,
            style: { gridRow: `${row} / span 3` },
            children: t(`roulette_${market}`),
          }),
        )}
      </div>

      <div className="riga-chances">
        {(
          [
            ['even', 'esterna'],
            ['odd', 'esterna'],
            ['red', 'rosso esterna'],
            ['black', 'nero esterna'],
          ] as const
        ).map(([market, cls]) =>
          cell({
            bet: simpleBet(market),
            className: cls,
            children: t(`roulette_${market}`).toUpperCase(),
          }),
        )}
      </div>

      <div className="riga-sestine">
        {SECTORS.map((name, i) =>
          cell({
            bet: insideBet('sixline', range(i * 6 + 1, i * 6 + 6)),
            className: 'esterna',
            children: name,
          }),
        )}
      </div>
    </section>
  )
}

type TableProps = Parameters<typeof RouletteTable>[0]

const sameRecord = (a: Record<string, number>, b: Record<string, number>) => {
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  )
}
const sameCounts = (a?: Map<number, number>, b?: Map<number, number>) => {
  if (a === b) return true
  if (!a || !b || a.size !== b.size) return false
  for (const [k, v] of a) if (b.get(k) !== v) return false
  return true
}

// La pagina si ridisegna ogni secondo per il timer: il tavolo (circa 180
// caselle) solo quando cambia davvero qualcosa, così il lavoro non ruba
// fotogrammi all'animazione della ruota. `onPlace` deve essere stabile.
export default memo(
  RouletteTable,
  (a: TableProps, b: TableProps) =>
    a.variant === b.variant &&
    a.locked === b.locked &&
    a.lastPocket === b.lastPocket &&
    a.winPocket === b.winPocket &&
    a.onPlace === b.onPlace &&
    sameRecord(a.chips, b.chips) &&
    sameCounts(a.counts, b.counts),
)
