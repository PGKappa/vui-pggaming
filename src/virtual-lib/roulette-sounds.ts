// Suoni della roulette, portati da pg-roulette (public/js/suoni.js) e
// sintetizzati in Web Audio: niente file da scaricare né licenze.
//
// Si imita il tavolo vero invece di suonare note: la fiche è un colpo secco
// sul panno, la pallina è rumore filtrato che gira e rallenta, ogni salto
// sulle caselle è un colpo sui separatori. Tutto passa per un riverbero
// breve, che fa la differenza fra un "bip" e un suono.
//
// I browser non lasciano suonare prima di un gesto del giocatore: il contesto
// audio parte al primo tocco sulla pagina (`unlock`).

import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'pgv.roulette.sounds'

type VoiceOptions = {
  type?: OscillatorType
  frequency: number
  endFrequency?: number
  volume?: number
  attack?: number
  duration?: number
  delay?: number
  reverb?: number
}

type HitOptions = {
  frequency?: number
  q?: number
  volume?: number
  duration?: number
  delay?: number
  filter?: BiquadFilterType
  reverb?: number
}

type Rolling = {
  source: AudioBufferSourceNode
  beat: OscillatorNode
  gain: GainNode
}

class RouletteSounds {
  enabled = true
  private ctx: AudioContext | null = null
  private out!: GainNode
  private send!: GainNode
  private noise!: AudioBuffer
  private rolling: Rolling | null = null
  private listeners = new Set<() => void>()

  constructor() {
    try {
      this.enabled = localStorage.getItem(STORAGE_KEY) !== 'off'
    } catch {
      this.enabled = true
    }
  }

  // ------------------------------------------------------- stato per React
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getEnabled = () => this.enabled

  setEnabled(enabled: boolean) {
    this.enabled = enabled
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off')
    } catch {
      // niente storage: la scelta vale per questa visita
    }
    if (enabled) this.unlock()
    else this.stopRolling()
    this.listeners.forEach((listener) => listener())
  }

  /** Al primo gesto: senza, il browser tiene l'audio sospeso. */
  unlock() {
    if (!this.enabled) return
    const ctx = this.prepare()
    if (ctx?.state === 'suspended') ctx.resume().catch(() => undefined)
  }

  /** Suona solo se il giocatore lo vuole e il browser lo permette già. */
  private ready() {
    if (!this.enabled) return null
    const ctx = this.prepare()
    return ctx && ctx.state === 'running' ? ctx : null
  }

  // ---------------------------------------------------------------- impianto
  private prepare() {
    if (this.ctx) return this.ctx
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!Ctx) return null
    const ctx = new Ctx()
    this.ctx = ctx

    // uscita generale, tenuta bassa: i suoni accompagnano, non coprono
    this.out = ctx.createGain()
    this.out.gain.value = 0.8
    this.out.connect(ctx.destination)

    // riverbero corto: l'idea della sala invece del suono "in cuffia"
    const reverb = ctx.createConvolver()
    reverb.buffer = this.impulse(ctx, 1.1, 2.6)
    const back = ctx.createGain()
    back.gain.value = 0.32
    reverb.connect(back).connect(this.out)
    this.send = ctx.createGain()
    this.send.connect(reverb)

    this.noise = this.noiseBuffer(ctx, 2)
    return ctx
  }

  /** Risposta all'impulso finta: rumore che si spegne. */
  private impulse(ctx: AudioContext, seconds: number, decay: number) {
    const length = Math.floor(ctx.sampleRate * seconds)
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel)
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay
      }
    }
    return buffer
  }

  private noiseBuffer(ctx: AudioContext, seconds: number) {
    const buffer = ctx.createBuffer(
      1,
      Math.floor(ctx.sampleRate * seconds),
      ctx.sampleRate,
    )
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  private toReverb(ctx: AudioContext, node: AudioNode, amount: number) {
    if (amount <= 0) return
    const gain = ctx.createGain()
    gain.gain.value = amount
    node.connect(gain).connect(this.send)
  }

  /** Voce semplice: un oscillatore con la sua campana di volume. */
  private voice(ctx: AudioContext, o: VoiceOptions) {
    const {
      type = 'sine',
      volume = 0.2,
      attack = 0.004,
      duration = 0.25,
      delay = 0,
      reverb = 0.25,
    } = o
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(o.frequency, t)
    if (o.endFrequency) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, o.endFrequency),
        t + duration,
      )
    }
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(volume, t + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(gain).connect(this.out)
    this.toReverb(ctx, gain, reverb)
    osc.start(t)
    osc.stop(t + duration + 0.05)
  }

  /** Colpo di rumore filtrato: legno, plastica, panno. */
  private hit(ctx: AudioContext, o: HitOptions) {
    const {
      frequency = 2400,
      q = 6,
      volume = 0.3,
      duration = 0.09,
      delay = 0,
      filter = 'bandpass',
      reverb = 0.2,
    } = o
    const t = ctx.currentTime + delay
    const source = ctx.createBufferSource()
    source.buffer = this.noise
    source.loop = true
    const biquad = ctx.createBiquadFilter()
    biquad.type = filter
    biquad.frequency.setValueAtTime(frequency, t)
    biquad.Q.value = q
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(Math.max(0.0001, volume), t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    source.connect(biquad).connect(gain).connect(this.out)
    this.toReverb(ctx, gain, reverb)
    source.start(t)
    source.stop(t + duration + 0.05)
  }

  // ------------------------------------------------------------------ suoni
  /** Fiche appoggiata sul panno: colpo sordo e tintinnio della plastica. */
  chip() {
    const ctx = this.ready()
    if (!ctx) return
    this.hit(ctx, {
      frequency: 620,
      q: 1.6,
      volume: 0.34,
      duration: 0.055,
      reverb: 0.12,
    })
    this.hit(ctx, {
      frequency: 3200,
      q: 3,
      volume: 0.18,
      duration: 0.035,
      delay: 0.005,
      reverb: 0.18,
    })
    this.voice(ctx, {
      type: 'triangle',
      frequency: 1180,
      endFrequency: 760,
      volume: 0.09,
      duration: 0.07,
      reverb: 0.15,
    })
  }

  /** Fiche tolta dal tappeto. */
  chipRemoved() {
    const ctx = this.ready()
    if (!ctx) return
    this.hit(ctx, {
      frequency: 1600,
      q: 2,
      volume: 0.16,
      duration: 0.05,
      reverb: 0.1,
    })
    this.voice(ctx, {
      frequency: 520,
      endFrequency: 300,
      volume: 0.08,
      duration: 0.12,
    })
  }

  /** Ultimi secondi delle puntate. */
  tick() {
    const ctx = this.ready()
    if (!ctx) return
    this.hit(ctx, {
      frequency: 1500,
      q: 8,
      volume: 0.16,
      duration: 0.03,
      reverb: 0.1,
    })
    this.voice(ctx, { frequency: 900, volume: 0.08, duration: 0.05 })
  }

  /** "Rien ne va plus": due colpi bassi di campana. */
  betsClosed() {
    const ctx = this.ready()
    if (!ctx) return
    this.voice(ctx, { frequency: 330, volume: 0.2, duration: 0.5, reverb: 0.5 })
    this.voice(ctx, {
      frequency: 247,
      volume: 0.22,
      duration: 0.9,
      delay: 0.18,
      reverb: 0.6,
    })
  }

  /**
   * Pallina che gira sulla pista: rumore filtrato che rallenta, con il
   * battito dei tasselli. Si spegne da sola dopo `durationMs` (l'impatto con
   * le caselle) o con `stopRolling`.
   */
  roll(durationMs: number) {
    const ctx = this.ready()
    if (!ctx) return
    this.stopRolling()
    const t = ctx.currentTime
    const duration = Math.max(0.6, durationMs / 1000)

    const source = ctx.createBufferSource()
    source.buffer = this.noise
    source.loop = true

    // il filtro che scende dà l'idea della pallina che perde velocità
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 9
    filter.frequency.setValueAtTime(2600, t)
    filter.frequency.exponentialRampToValueAtTime(800, t + duration)

    // battito dei tasselli: più lento man mano che la pallina rallenta
    const beat = ctx.createOscillator()
    beat.type = 'sawtooth'
    beat.frequency.setValueAtTime(26, t)
    beat.frequency.exponentialRampToValueAtTime(8, t + duration)
    const depth = ctx.createGain()
    depth.gain.value = 0.5

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(
      0.18,
      t + Math.min(0.3, duration / 3),
    )
    gain.gain.setValueAtTime(0.18, t + duration * 0.6)
    gain.gain.exponentialRampToValueAtTime(0.04, t + duration)

    beat.connect(depth).connect(gain.gain)
    source.connect(filter).connect(gain).connect(this.out)
    this.toReverb(ctx, gain, 0.3)

    source.start(t)
    beat.start(t)
    source.stop(t + duration + 0.1)
    beat.stop(t + duration + 0.1)
    this.rolling = { source, beat, gain }
  }

  stopRolling() {
    const rolling = this.rolling
    this.rolling = null
    if (!rolling || !this.ctx) return
    try {
      const t = this.ctx.currentTime
      rolling.gain.gain.cancelScheduledValues(t)
      rolling.gain.gain.setValueAtTime(rolling.gain.gain.value || 0.0001, t)
      rolling.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08)
      rolling.source.stop(t + 0.15)
      rolling.beat.stop(t + 0.15)
    } catch {
      // già fermata
    }
  }

  /**
   * La pallina batte sui separatori delle caselle: `strength` 1 al primo
   * impatto, sempre meno nei salti successivi. Un colpo secco metallico più
   * un piccolo rimbalzo subito dopo.
   */
  bounce(strength: number) {
    const ctx = this.ready()
    if (!ctx) return
    this.stopRolling()
    const s = Math.max(0.15, Math.min(1, strength))
    const pitch = 1150 + (1 - s) * 500
    this.hit(ctx, {
      frequency: pitch,
      q: 5,
      volume: 0.26 * s,
      duration: 0.05,
      reverb: 0.3,
    })
    this.hit(ctx, {
      frequency: pitch * 2.4,
      q: 9,
      volume: 0.1 * s,
      duration: 0.03,
      delay: 0.004,
      reverb: 0.25,
    })
    this.hit(ctx, {
      frequency: pitch * 1.15,
      q: 5,
      volume: 0.1 * s,
      duration: 0.035,
      delay: 0.03 + 0.03 * s,
      reverb: 0.3,
    })
  }

  /** La pallina si ferma nella casella: ultimi tocchi ravvicinati. */
  settle() {
    const ctx = this.ready()
    if (!ctx) return
    ;[0, 0.05, 0.085].forEach((delay, i) => {
      this.hit(ctx, {
        frequency: 1500 + i * 160,
        q: 5,
        volume: 0.07 / (i + 1),
        duration: 0.035,
        delay,
        reverb: 0.3,
      })
    })
    this.voice(ctx, {
      frequency: 420,
      endFrequency: 280,
      volume: 0.06,
      duration: 0.3,
      delay: 0.09,
      reverb: 0.4,
    })
  }
}

const noop = () => {}
const SERVER: Pick<RouletteSounds, 'subscribe' | 'getEnabled'> = {
  subscribe: () => noop,
  getEnabled: () => false,
}

let instance: RouletteSounds | null = null

/** Suoni della roulette (null fuori dal browser). */
export function rouletteSounds(): RouletteSounds | null {
  if (typeof window === 'undefined') return null
  if (!instance) {
    instance = new RouletteSounds()
    // il primo tocco sulla pagina sblocca l'audio, come chiedono i browser
    const sounds = instance
    for (const name of ['pointerdown', 'keydown']) {
      window.addEventListener(name, () => sounds.unlock(), { passive: true })
    }
  }
  return instance
}

/** Audio acceso o spento, con l'interruttore per React. */
export function useRouletteSoundsEnabled() {
  const sounds = rouletteSounds() ?? SERVER
  const enabled = useSyncExternalStore(
    sounds.subscribe,
    sounds.getEnabled,
    SERVER.getEnabled,
  )
  return [
    enabled,
    (next: boolean) => rouletteSounds()?.setEnabled(next),
  ] as const
}
