'use client'

import dynamic from 'next/dynamic'
import { Maximize, Minimize, Power, VideoOff } from 'lucide-react'
import { useContext, useEffect, useRef, useState } from 'react'
import LoadingSpinner from './loading-spinner'
import HlsVideo from './hls-video'
import { Discipline } from '@/virtual-lib/types'
import { getDisciplineStream } from '@/virtual-lib/channels'
import { RootContext } from '@/virtual-contexts/root-context'

const ReactPlayer = dynamic(() => import('react-player'), { ssr: false })

// una pagina HTML (viewer) va in iframe, un flusso video nel player
const isViewerPage = (url: string) => /\.html?(\?|#|$)/i.test(url)

const isHlsStream = (url: string) => /\.m3u8($|\?|#)/i.test(url)

export default function VideoStreamCard(props: {
  streamUrl?: string | undefined
  discipline?: Discipline
}) {
  // Usa streamUrl se fornito, altrimenti la diretta del canale della
  
  const { cashierData } = useContext(RootContext)
  const disciplineStream = props.discipline
    ? getDisciplineStream(cashierData, props.discipline)
    : undefined
  const urls = props.streamUrl ? [props.streamUrl] : disciplineStream?.urls

 
  const urlsKey = urls?.join(';') ?? ''
  const [urlIndex, setUrlIndex] = useState(0)
  const [failedKey, setFailedKey] = useState<string | undefined>(undefined)
  useEffect(() => {
    setUrlIndex(0)
    setFailedKey(undefined)
  }, [urlsKey])
  const allFailed = failedKey === urlsKey && urlsKey !== ''
  const videoUrl = allFailed ? undefined : urls?.[urlIndex]

  
  const [reloadKey, setReloadKey] = useState(0)

  
  const nextStream = () => {
    if (urls && urlIndex + 1 < urls.length) {
      setUrlIndex(urlIndex + 1)
    } else {
      setFailedKey(urlsKey)
    }
  }

  const handlePlayerError = (error: unknown, data?: { fatal?: boolean }) => {
    if (
      error instanceof DOMException &&
      (error.name === 'AbortError' || error.name === 'NotAllowedError')
    ) {
      return
    }
    if (data && data.fatal === false) return
    nextStream()
  }

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) return
      setUrlIndex(0)
      setFailedKey(undefined)
      setReloadKey((key) => key + 1)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [])

  
  useEffect(() => {
    if (!allFailed) return
    const timer = setTimeout(() => {
      setUrlIndex(0)
      setFailedKey(undefined)
      setReloadKey((key) => key + 1)
    }, 15000)
    return () => clearTimeout(timer)
  }, [allFailed])
  const showInIframe =
    !!videoUrl &&
    (isViewerPage(videoUrl) ||
      (!props.streamUrl && !!disciplineStream?.embedded))

  // spento, il player viene smontato: niente flusso scaricato
  const [videoOn, setVideoOn] = useState(true)

  // a schermo intero va il riquadro (non solo il <video>), così i tasti
  // restano visibili sopra il video
  const containerRef = useRef<HTMLDivElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const onChange = () =>
      setIsFullscreen(document.fullscreenElement === containerRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
      return
    }
    const container = containerRef.current
    if (container?.requestFullscreen) {
      container.requestFullscreen().catch(() => {})
      return
    }
    // iPhone: niente fullscreen sugli elementi, solo sul <video> nativo
    const video = container?.querySelector('video') as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null
    video?.webkitEnterFullscreen?.()
  }

  return (
    <div
      ref={containerRef}
      className="relative aspect-video overflow-hidden bg-black shadow-sm [&:fullscreen]:aspect-auto"
    >
      <button
        type="button"
        aria-pressed={videoOn}
        aria-label="Video on/off"
        onClick={() => setVideoOn((on) => !on)}
        className={`absolute right-2 top-2 z-10 flex size-8 items-center justify-center rounded-sm text-white shadow transition-colors ${
          videoOn
            ? 'bg-black/50 hover:bg-black/70'
            : 'bg-tertiary hover:bg-tertiary/85'
        }`}
      >
        <Power className="size-4" />
      </button>

      {videoOn && (
        <button
          type="button"
          aria-label="Fullscreen"
          onClick={toggleFullscreen}
          className="absolute bottom-2 right-2 z-10 flex size-8 items-center justify-center rounded-sm bg-black/50 text-white shadow transition-colors hover:bg-black/70"
        >
          {isFullscreen ? (
            <Minimize className="size-4" />
          ) : (
            <Maximize className="size-4" />
          )}
        </button>
      )}

      {!videoOn ? (
        <div className="flex h-full items-center justify-center">
          <Power className="size-16 text-white/20" />
        </div>
      ) : showInIframe ? (
        <iframe
          src={videoUrl}
          title="Video"
          allow="autoplay; fullscreen"
          className="size-full border-0"
        />
      ) : videoUrl && isHlsStream(videoUrl) ? (
        <HlsVideo
          key={`${videoUrl}#${reloadKey}`}
          url={videoUrl}
          onFatalError={nextStream}
        />
      ) : videoUrl ? (
        <ReactPlayer
          key={`${videoUrl}#${reloadKey}`}
          playing={true}
          controls={false}
          url={videoUrl}
          width="100%"
          height="100%"
          muted={true}
          onError={handlePlayerError}
        />
      ) : props.discipline || allFailed ? (
        // disciplina senza diretta configurata o flussi tutti non
        // disponibili: niente caricamento infinito
        <div className="flex h-full items-center justify-center">
          <VideoOff className="size-16 text-white/20" />
        </div>
      ) : (
        <div className="flex h-full items-center justify-center">
          <LoadingSpinner />
        </div>
      )}
    </div>
  )
}
