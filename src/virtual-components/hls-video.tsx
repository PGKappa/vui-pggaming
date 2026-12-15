'use client'

import { useEffect, useRef } from 'react'


const HLS_SDK_URL = 'https://cdn.jsdelivr.net/npm/hls.js@1.1.4/dist/hls.min.js'

type HlsInstance = {
  loadSource: (url: string) => void
  attachMedia: (media: HTMLMediaElement) => void
  startLoad: () => void
  recoverMediaError: () => void
  destroy: () => void
  on: (event: string, cb: (event: string, data: any) => void) => void
}
type HlsStatic = {
  new (config?: object): HlsInstance
  isSupported: () => boolean
  Events: Record<string, string>
  ErrorTypes: Record<string, string>
}

let sdkPromise: Promise<HlsStatic> | undefined


function loadHls(): Promise<HlsStatic> {
  const existing = (window as any).Hls as HlsStatic | undefined
  if (existing) return Promise.resolve(existing)
  if (!sdkPromise) {
    sdkPromise = new Promise<HlsStatic>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = HLS_SDK_URL
      script.async = true
      script.onload = () => resolve((window as any).Hls)
      script.onerror = () => {
        sdkPromise = undefined
        reject(new Error('hls.js non caricato'))
      }
      document.head.appendChild(script)
    })
  }
  return sdkPromise
}

const MAX_RECOVERIES = 3


export default function HlsVideo(props: {
  url: string
  /** il flusso non è recuperabile: passare al successivo */
  onFatalError?: () => void
}) {
  const { url } = props
  const videoRef = useRef<HTMLVideoElement>(null)
  const onFatalErrorRef = useRef(props.onFatalError)
  onFatalErrorRef.current = props.onFatalError

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    let cancelled = false
    let hls: HlsInstance | undefined
    const fail = () => {
      if (!cancelled) onFatalErrorRef.current?.()
    }
    // play() rifiutato (scheda nascosta, pausa del browser): non è un errore
    // del flusso, il browser riprende da solo
    const play = () => video.play().catch(() => {})

    const playNatively = () => {
      video.src = url
      video.addEventListener('loadedmetadata', play, { once: true })
      video.addEventListener('error', fail)
    }

    loadHls()
      .then((Hls) => {
        if (cancelled) return
        if (!Hls.isSupported()) {
          playNatively()
          return
        }
        const instance = new Hls({ liveDurationInfinity: true })
        hls = instance
        let recoveries = 0
        instance.on(Hls.Events.MANIFEST_PARSED, play)
        instance.on(Hls.Events.FRAG_BUFFERED, () => {
          recoveries = 0
        })
        instance.on(Hls.Events.ERROR, (_event, data) => {
          if (!data?.fatal) return
          if (recoveries < MAX_RECOVERIES) {
            recoveries += 1
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              instance.startLoad()
              return
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              instance.recoverMediaError()
              return
            }
          }
          fail()
        })
        instance.loadSource(url)
        instance.attachMedia(video)
      })
      .catch(() => {
        if (cancelled) return
        
        if (video.canPlayType('application/vnd.apple.mpegurl')) playNatively()
        else fail()
      })

    return () => {
      cancelled = true
      hls?.destroy()
      video.removeEventListener('loadedmetadata', play)
      video.removeEventListener('error', fail)
      video.removeAttribute('src')
      video.load()
    }
  }, [url])

  return (
    <video
      ref={videoRef}
      muted
      autoPlay
      playsInline
      className="size-full bg-black object-contain"
    />
  )
}
