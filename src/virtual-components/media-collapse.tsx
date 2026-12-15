import { ReactNode, useEffect, useState } from 'react'

const DURATION = 500

type MediaCollapseProps = {
  open: boolean
  children: ReactNode
}

/**
 * Apre/chiude il contenuto con un'animazione di altezza + dissolvenza.
 * Da chiuso il contenuto viene smontato (a fine animazione), così il video
 * non continua a scaricare il flusso.
 */
export default function MediaCollapse({ open, children }: MediaCollapseProps) {
  const [mounted, setMounted] = useState(open)
  const [expanded, setExpanded] = useState(open)

  useEffect(() => {
    if (open) {
      setMounted(true)
      // doppio frame: il contenuto viene prima montato chiuso, poi si espande
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setExpanded(true))
      })
      return () => cancelAnimationFrame(frame)
    }
    setExpanded(false)
    const timer = setTimeout(() => setMounted(false), DURATION)
    return () => clearTimeout(timer)
  }, [open])

  if (!mounted) return null

  return (
    <div
      className="grid transition-[grid-template-rows,opacity] ease-in-out motion-reduce:transition-none"
      style={{
        gridTemplateRows: expanded ? '1fr' : '0fr',
        opacity: expanded ? 1 : 0,
        transitionDuration: `${DURATION}ms`,
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
