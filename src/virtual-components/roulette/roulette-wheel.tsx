'use client'
// Ruota in SVG, portata da pg-roulette (public/js/wheel.js). Il rotore gira
// sempre; al lancio la pallina corre in senso antiorario sulla pista,
// rallenta, scende a spirale verso le caselle, sbatte sui separatori e fa
// qualche salto sempre più basso prima di fermarsi nella casella estratta.
//
// Fluidità: la ruota è divisa in strati sovrapposti (conca fissa, rotore,
// pallina, riflessi fissi). A ogni fotogramma cambiano solo i `transform` CSS
// del rotore e della pallina, che la scheda video compone senza ridisegnare
// l'SVG: niente attributi SVG né filtri ricalcolati per fotogramma (prima la
// sfocatura della conca e la scia della pallina si rifacevano ogni volta e
// davano i microscatti). La scia è fatta da pallini che svaniscono.

import { RouletteVariant } from '@/virtual-lib/channels'
import { colorOf, labelOf, WHEEL_ORDER } from '@/virtual-lib/roulette'
import { rouletteSounds } from '@/virtual-lib/roulette-sounds'
import { useEffect, useRef } from 'react'

const NS = 'http://www.w3.org/2000/svg'
const R = {
  rim: 360,
  track: 322,
  pocketOuter: 266,
  pocketInner: 196,
  cone: 190,
  hub: 62,
  ballTrack: 294,
  ballPocket: 212,
}
const FILL = { red: '#b3121b', black: '#111113', green: '#0c7a33' }
/** Velocità costante del rotore (gradi al secondo, senso orario). */
const ROTOR_SPEED = 22
/** Lato del viewBox dell'SVG: le misure R sono in queste unità. */
const VIEW = 740
/** Opacità dei pallini della scia, dal più vicino alla pallina. */
const TRAIL = [0.34, 0.2, 0.11, 0.05]

function layer(parent: HTMLElement) {
  const div = document.createElement('div')
  div.style.cssText = 'position:absolute;inset:0;pointer-events:none'
  parent.appendChild(div)
  return div
}

function svgIn(parent: HTMLElement) {
  return node(
    'svg',
    {
      viewBox: `${-VIEW / 2} ${-VIEW / 2} ${VIEW} ${VIEW}`,
      width: '100%',
      height: '100%',
    },
    parent,
  )
}

function ballDiv(parent: HTMLElement, css: string) {
  const div = document.createElement('div')
  div.style.cssText = `position:absolute;left:50%;top:50%;border-radius:50%;visibility:hidden;will-change:transform;${css}`
  parent.appendChild(div)
  return div
}

function node(
  tag: string,
  attrs: Record<string, string | number>,
  parent?: Element,
) {
  const n = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v))
  if (parent) parent.appendChild(n)
  return n
}

const polar = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180
  return [r * Math.sin(a), -r * Math.cos(a)]
}
const easeOutCubic = (p: number) => 1 - (1 - p) ** 3
const easeInQuad = (p: number) => p * p
const easeOutQuad = (p: number) => 1 - (1 - p) ** 2

/** Fasi del lancio, in frazioni della durata. */
const DROP_AT = 0.6 // lascia la pista e scende a spirale
const IMPACT_AT = 0.74 // tocca i separatori: da qui salta
/** Raggio del primo impatto: il bordo esterno delle caselle. */
const IMPACT_RADIUS = R.pocketOuter - 8
/**
 * Salti dopo l'impatto: fine di ogni salto (frazione della fase) e altezza
 * relativa. L'ultimo tratto, ad altezza 0, è l'assestamento nella casella.
 */
const HOPS: [end: number, height: number][] = [
  [0.3, 1],
  [0.53, 0.55],
  [0.7, 0.28],
  [0.82, 0.12],
  [1, 0],
]
/** Altezza del salto più alto: ingrandimento della pallina e stacco ombra. */
const HOP_SCALE = 0.5
const HOP_SHADOW = 14

/** Altezza del salto (0..1) nella fase dei salti `q` (0..1). */
function hopHeight(q: number) {
  let from = 0
  for (const [end, height] of HOPS) {
    if (q <= end)
      return height * Math.sin((Math.PI * (q - from)) / (end - from))
    from = end
  }
  return 0
}

type Spin = {
  startedAt: number
  duration: number
  start: number
  end: number
  index: number
  /**
   * Distanza (gradi) dalla casella estratta, sul rotore, al primo impatto:
   * da lì la pallina salta sopra le caselle girando con il rotore.
   */
  impactOffset?: number
  /** esponente della frenata nei salti: raccorda la velocità all'impatto */
  impactEase?: number
  /** tratto di HOPS in corso, per il colpo all'inizio di ogni salto */
  hopSegment?: number
}

class Wheel {
  private order: number[]
  private seg: number
  private rotor = 0
  private ball = {
    visible: false,
    angle: 0,
    radius: R.ballTrack,
    lockedIndex: null as number | null,
    /** altezza del salto, 0 = appoggiata */
    hop: 0,
  }
  private spin: Spin | null = null
  private last = performance.now()
  private raf = 0
  /** px per unità del viewBox, aggiornato dal ResizeObserver */
  private scale = 0
  private resize: ResizeObserver
  private rotorLayer!: HTMLDivElement
  private rotorEl!: Element
  private ballEl!: HTMLDivElement
  private ombraEl!: HTMLDivElement
  private trailEls: HTMLDivElement[] = []
  private ballShown = false

  constructor(container: HTMLElement, order: number[]) {
    this.order = order
    this.seg = 360 / order.length
    container.replaceChildren()
    container.style.position = 'relative'
    this.build(container)
    this.resize = new ResizeObserver(() => this.applySize(container))
    this.resize.observe(container)
    this.applySize(container)
    this.raf = requestAnimationFrame(this.frame)
  }

  destroy() {
    rouletteSounds()?.stopRolling()
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
  }

  /** Dimensioni di pallina, ombra e scia in px (solo quando cambia il lato). */
  private applySize(container: HTMLElement) {
    const side = container.clientWidth
    if (!side) return
    this.scale = side / VIEW
    const size = (el: HTMLDivElement, w: number, h: number) => {
      el.style.width = `${w * this.scale}px`
      el.style.height = `${h * this.scale}px`
      el.style.marginLeft = `${(-w * this.scale) / 2}px`
      el.style.marginTop = `${(-h * this.scale) / 2}px`
    }
    size(this.ballEl, 22, 22)
    size(this.ombraEl, 26, 18)
    this.trailEls.forEach((el) => size(el, 20, 20))
  }

  private build(container: HTMLElement) {
    // strato 1: conca e pista, fissi
    const svg = svgIn(layer(container))
    const defs = node('defs', {}, svg)
    const radial = (
      id: string,
      stops: [string, string, number?][],
      attrs: Record<string, string> = {},
    ) => {
      const g = node('radialGradient', { id, ...attrs }, defs)
      for (const [offset, color, opacity] of stops) {
        node(
          'stop',
          {
            offset,
            'stop-color': color,
            ...(opacity === undefined ? {} : { 'stop-opacity': opacity }),
          },
          g,
        )
      }
    }
    // la luce arriva da sinistra in alto: i gradienti sono spostati di conseguenza
    radial(
      'wRim',
      [
        ['0.78', '#3b2a1b'],
        ['0.88', '#1a1210'],
        ['1', '#0a0706'],
      ],
      { cx: '38%', cy: '26%', r: '78%' },
    )
    radial(
      'wCone',
      [
        ['0', '#4a3524'],
        ['0.45', '#231a12'],
        ['1', '#050404'],
      ],
      { cx: '38%', cy: '28%', r: '75%' },
    )
    radial(
      'wHub',
      [
        ['0', '#fff6d8'],
        ['0.4', '#e0b257'],
        ['1', '#6e4c16'],
      ],
      { cx: '36%', cy: '30%', r: '70%' },
    )
    radial(
      'wBall',
      [
        ['0', '#ffffff'],
        ['0.45', '#f2f2f2'],
        ['1', '#8d8d8d'],
      ],
      { cx: '32%', cy: '28%', r: '70%' },
    )
    // alone scuro verso il bordo: dà profondità alla conca
    radial('wConca', [
      ['0.68', '#000000', 0],
      ['0.92', '#000000', 0.3],
      ['1', '#000000', 0.6],
    ])
    // riflesso della luce sulla pista
    const gloss = node(
      'linearGradient',
      { id: 'wGloss', x1: '0', y1: '0', x2: '0.6', y2: '1' },
      defs,
    )
    node(
      'stop',
      { offset: '0', 'stop-color': '#ffffff', 'stop-opacity': '0.14' },
      gloss,
    )
    node(
      'stop',
      { offset: '0.55', 'stop-color': '#ffffff', 'stop-opacity': '0.02' },
      gloss,
    )
    node(
      'stop',
      { offset: '1', 'stop-color': '#ffffff', 'stop-opacity': '0' },
      gloss,
    )

    // profondità di campo: la corona esterna resta leggermente fuori fuoco
    const sfocato = node(
      'filter',
      { id: 'wFuoco', x: '-20%', y: '-20%', width: '140%', height: '140%' },
      defs,
    )
    node('feGaussianBlur', { stdDeviation: '2.6' }, sfocato)

    // conca esterna
    const conca = node('g', { filter: 'url(#wFuoco)' }, svg)
    node(
      'circle',
      { r: R.rim, fill: 'url(#wRim)', stroke: '#d9a94a', 'stroke-width': 5 },
      conca,
    )
    node(
      'circle',
      {
        r: R.rim - 16,
        fill: 'none',
        stroke: '#8c6420',
        'stroke-width': 2,
        'stroke-opacity': 0.7,
      },
      conca,
    )
    for (let i = 0; i < 8; i++) {
      const [x, y] = polar(342, i * 45 + 22.5)
      node(
        'path',
        {
          d: 'M0-9L4 0 0 9-4 0z',
          fill: '#d9a94a',
          transform: `translate(${x} ${y}) rotate(${i * 45 + 22.5})`,
        },
        conca,
      )
    }

    // pista della pallina
    node(
      'circle',
      { r: R.track, fill: '#0f0b0c', stroke: '#8c6420', 'stroke-width': 2 },
      svg,
    )
    node(
      'circle',
      {
        r: R.track - 10,
        fill: 'none',
        stroke: '#000',
        'stroke-opacity': 0.55,
        'stroke-width': 12,
      },
      svg,
    )

    // strato 2: rotore, ruotato con un transform CSS (composto dalla GPU)
    this.rotorLayer = layer(container)
    this.rotorLayer.style.willChange = 'transform'
    this.rotorEl = node('g', {}, svgIn(this.rotorLayer))
    this.order.forEach((pocket, i) => {
      const a0 = (i - 0.5) * this.seg
      const a1 = (i + 0.5) * this.seg
      const [x0, y0] = polar(R.pocketOuter, a0)
      const [x1, y1] = polar(R.pocketOuter, a1)
      const [x2, y2] = polar(R.pocketInner, a1)
      const [x3, y3] = polar(R.pocketInner, a0)
      node(
        'path',
        {
          d: `M${x0} ${y0}A${R.pocketOuter} ${R.pocketOuter} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${R.pocketInner} ${R.pocketInner} 0 0 0 ${x3} ${y3}Z`,
          fill: FILL[colorOf(pocket)],
          stroke: '#c9a04a',
          'stroke-width': 1.2,
        },
        this.rotorEl,
      )
      const text = node(
        'text',
        {
          transform: `rotate(${i * this.seg}) translate(0 ${-(R.pocketOuter - 26)})`,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          fill: '#fff',
          'font-family': 'Barlow Condensed, Arial Narrow, sans-serif',
          'font-weight': 700,
          'font-size': 27,
        },
        this.rotorEl,
      )
      text.textContent = labelOf(pocket)
    })
    node(
      'circle',
      { r: R.pocketInner, fill: 'none', stroke: '#d9a94a', 'stroke-width': 3 },
      this.rotorEl,
    )
    node('circle', { r: R.cone, fill: 'url(#wCone)' }, this.rotorEl)
    // il cono è incassato: un'ombra interna lo stacca dalla corona
    node(
      'circle',
      {
        r: R.cone - 6,
        fill: 'none',
        stroke: '#000',
        'stroke-opacity': 0.5,
        'stroke-width': 12,
      },
      this.rotorEl,
    )
    for (let i = 0; i < 4; i++) {
      node(
        'rect',
        {
          x: -7,
          y: -150,
          width: 14,
          height: 150,
          rx: 7,
          fill: 'url(#wHub)',
          transform: `rotate(${i * 90 + 45})`,
        },
        this.rotorEl,
      )
      node(
        'circle',
        {
          cx: 0,
          cy: -150,
          r: 13,
          fill: 'url(#wHub)',
          transform: `rotate(${i * 90 + 45})`,
        },
        this.rotorEl,
      )
    }
    node(
      'circle',
      { r: R.hub, fill: 'url(#wHub)', stroke: '#6e4c16', 'stroke-width': 3 },
      this.rotorEl,
    )
    node(
      'circle',
      {
        r: 30,
        fill: 'none',
        stroke: '#fff3cf',
        'stroke-opacity': 0.5,
        'stroke-width': 2,
      },
      this.rotorEl,
    )

    // strato 3: pallina in HTML, spostata con translate3d. Prima l'ombra sul
    // fondo della conca, poi la scia, poi la pallina illuminata
    const balls = layer(container)
    this.ombraEl = ballDiv(
      balls,
      'background:radial-gradient(closest-side,rgba(0,0,0,.55),rgba(0,0,0,0))',
    )
    this.trailEls = TRAIL.map((opacity) =>
      ballDiv(
        balls,
        `opacity:${opacity};background:radial-gradient(circle at 35% 30%,#fff,#cfcfcf 70%,rgba(160,160,160,0))`,
      ),
    )
    this.ballEl = ballDiv(
      balls,
      'background:radial-gradient(circle at 32% 28%,#fff 0%,#f2f2f2 45%,#8d8d8d 100%);box-shadow:0 0 2px rgba(0,0,0,.6)',
    )

    // strato 4: luce e ombra sopra a tutto, fissi
    const top = svgIn(layer(container))
    node(
      'ellipse',
      {
        cx: -70,
        cy: -120,
        rx: 250,
        ry: 190,
        fill: 'url(#wGloss)',
        'pointer-events': 'none',
      },
      top,
    )
    node(
      'circle',
      { r: R.rim, fill: 'url(#wConca)', 'pointer-events': 'none' },
      top,
    )
  }

  /** Distanza (gradi) fra i pallini della scia: 0 = nessuna scia. */
  private trailGap = 0
  private scia(quanta: number) {
    this.trailGap = quanta > 0.4 ? quanta * 0.9 : 0
  }

  private indexOf(pocket: number) {
    return this.order.indexOf(pocket)
  }

  /** Mette subito la pallina nella casella (es. chi apre a giro concluso). */
  place(pocket: number) {
    const index = this.indexOf(pocket)
    if (index < 0) return
    this.spin = null
    this.scia(0)
    this.ball = {
      visible: true,
      angle: 0,
      radius: R.ballPocket,
      lockedIndex: index,
      hop: 0,
    }
  }

  /** Toglie la pallina dalla ruota (nuovo giro in attesa). */
  clear() {
    if (this.spin) rouletteSounds()?.stopRolling()
    this.spin = null
    this.scia(0)
    this.ball = {
      visible: false,
      angle: 0,
      radius: R.ballTrack,
      lockedIndex: null,
      hop: 0,
    }
    this.showBall(false)
  }

  private showBall(visible: boolean) {
    if (this.ballShown === visible) return
    this.ballShown = visible
    const v = visible ? 'visible' : 'hidden'
    this.ballEl.style.visibility = v
    this.ombraEl.style.visibility = v
    if (!visible) this.trailEls.forEach((el) => (el.style.visibility = v))
  }

  private moveTo(
    el: HTMLDivElement,
    radius: number,
    angle: number,
    dx = 0,
    dy = 0,
    zoom = 1,
  ) {
    const [x, y] = polar(radius, angle)
    el.style.transform = `translate3d(${(x + dx) * this.scale}px,${(y + dy) * this.scale}px,0)${zoom === 1 ? '' : ` scale(${zoom})`}`
  }

  /** Lancia la pallina: si ferma sulla casella `pocket` dopo `durationMs`. */
  spinTo(pocket: number, durationMs: number) {
    const index = this.indexOf(pocket)
    if (index < 0) return
    const duration = Math.max(1_500, durationMs)
    const start = this.ball.visible ? this.ballWorldAngle() : this.rotor + 180
    const target =
      index * this.seg + this.rotor + (ROTOR_SPEED * duration) / 1000
    let end = target
    while (start - end < 6 * 360) end -= 360
    this.spin = { startedAt: performance.now(), duration, start, end, index }
    // rotolamento sulla pista fino all'impatto con le caselle
    rouletteSounds()?.roll(IMPACT_AT * duration)
    this.ball = {
      visible: true,
      angle: start,
      radius: R.ballTrack,
      lockedIndex: null,
      hop: 0,
    }
  }

  private ballWorldAngle() {
    return this.ball.lockedIndex === null
      ? this.ball.angle
      : this.ball.lockedIndex * this.seg + this.rotor
  }

  private frame = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    this.rotor = (this.rotor + ROTOR_SPEED * dt) % 360000

    if (this.spin) {
      const spin = this.spin
      const { startedAt, duration, start, end, index } = spin
      const p = Math.min(1, (now - startedAt) / duration)
      const precedente = this.ball.angle
      const pocketAngle = index * this.seg + this.rotor

      if (p < IMPACT_AT) {
        // corsa sulla pista, poi discesa a spirale (accelera cadendo)
        this.ball.angle = start + (end - start) * easeOutCubic(p)
        const drop = Math.max(0, (p - DROP_AT) / (IMPACT_AT - DROP_AT))
        this.ball.radius =
          R.ballTrack + (IMPACT_RADIUS - R.ballTrack) * easeInQuad(drop)
        this.ball.hop = 0
      } else {
        // salti sopra le caselle: la pallina ormai gira con il rotore e
        // recupera la distanza dalla casella estratta salto dopo salto
        if (spin.impactOffset === undefined) {
          // la pallina va verso angoli minori: distanza in avanti, 0..360
          const offset = (((this.ball.angle - pocketAngle) % 360) + 360) % 360
          spin.impactOffset = offset
          // distanza residua offset·(1-q)^k: con k = v·T/offset la pallina
          // entra nei salti alla velocità che aveva (rispetto al rotore) e
          // da lì frena soltanto, fino a fermarsi nella casella
          const relSpeed =
            Math.abs(this.ball.angle - precedente) / Math.max(0.001, dt) +
            ROTOR_SPEED
          const phaseSeconds = ((1 - IMPACT_AT) * duration) / 1000
          spin.impactEase =
            offset > 0
              ? Math.min(3, Math.max(1.2, (relSpeed * phaseSeconds) / offset))
              : 2
        }
        const q = (p - IMPACT_AT) / (1 - IMPACT_AT)
        // un colpo all'inizio di ogni salto, l'assestamento nell'ultimo tratto
        const segment = HOPS.findIndex(([end]) => q <= end)
        if (segment > (spin.hopSegment ?? -1)) {
          spin.hopSegment = segment
          const height = HOPS[segment]?.[1] ?? 0
          if (height > 0) rouletteSounds()?.bounce(height)
          else rouletteSounds()?.settle()
        }
        this.ball.angle =
          pocketAngle + spin.impactOffset * (1 - q) ** (spin.impactEase ?? 2)
        this.ball.hop = hopHeight(q)
        this.ball.radius =
          IMPACT_RADIUS + (R.ballPocket - IMPACT_RADIUS) * easeOutQuad(q)
      }

      // più corre, più la pallina si allunga: la scia dà il senso del movimento
      const velocita =
        Math.abs(this.ball.angle - precedente) / Math.max(0.001, dt)
      this.scia(p < IMPACT_AT ? Math.min(7, velocita / 160) : 0)
      if (p >= 1) {
        this.spin = null
        this.ball.lockedIndex = index
        this.ball.radius = R.ballPocket
        this.ball.hop = 0
        this.scia(0)
      }
    }

    this.rotorLayer.style.transform = `rotate(${this.rotor}deg)`
    if (this.ball.visible) {
      const angle = this.ballWorldAngle()
      // in salto la pallina si avvicina alla vista (più grande) e l'ombra,
      // che resta sul fondo, si stacca e si allarga
      const hop = this.ball.hop
      this.moveTo(
        this.ballEl,
        this.ball.radius,
        angle,
        0,
        0,
        1 + hop * HOP_SCALE,
      )
      this.moveTo(
        this.ombraEl,
        this.ball.radius,
        angle,
        4 + hop * HOP_SHADOW * 0.6,
        7 + hop * HOP_SHADOW,
        1 + hop * 0.3,
      )
      // scia: pallini dietro la pallina (che corre verso angoli minori)
      this.trailEls.forEach((el, k) => {
        if (this.trailGap > 0) {
          this.moveTo(el, this.ball.radius, angle + (k + 1) * this.trailGap)
          el.style.visibility = 'visible'
        } else {
          el.style.visibility = 'hidden'
        }
      })
      this.showBall(true)
    }
    this.raf = requestAnimationFrame(this.frame)
  }
}

/**
 * Stato della pallina deciso dalla pagina:
 * - spin: in corsa verso `pocket`, si ferma all'istante `landsAt` (ms epoch);
 * - rest: ferma su `pocket`;
 * - idle: nessuna pallina (puntate aperte).
 */
export type WheelBall =
  | { mode: 'spin'; pocket: number; landsAt: number; id: string }
  | { mode: 'rest'; pocket: number; id: string }
  | { mode: 'idle' }

export default function RouletteWheel({
  variant,
  ball,
  className,
}: {
  variant: RouletteVariant
  ball: WheelBall
  className?: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const wheelRef = useRef<Wheel | null>(null)
  // ultimo stato applicato: la pallina riparte solo se cambia giro o modo
  const appliedRef = useRef<string>('')

  useEffect(() => {
    if (!containerRef.current) return
    const wheel = new Wheel(containerRef.current, WHEEL_ORDER[variant])
    wheelRef.current = wheel
    appliedRef.current = ''
    return () => {
      wheel.destroy()
      wheelRef.current = null
    }
  }, [variant])

  const signature =
    ball.mode === 'idle' ? 'idle' : `${ball.mode}:${ball.id}:${ball.pocket}`
  useEffect(() => {
    const wheel = wheelRef.current
    if (!wheel || appliedRef.current === signature) return
    // una pallina già in corsa per lo stesso giro si lascia arrivare
    if (
      ball.mode === 'rest' &&
      appliedRef.current === `spin:${ball.id}:${ball.pocket}`
    ) {
      appliedRef.current = signature
      return
    }
    appliedRef.current = signature
    if (ball.mode === 'idle') wheel.clear()
    else if (ball.mode === 'rest') wheel.place(ball.pocket)
    else wheel.spinTo(ball.pocket, ball.landsAt - Date.now())
  }, [signature, ball, variant])

  return <div ref={containerRef} className={className} />
}
