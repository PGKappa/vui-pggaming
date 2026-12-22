'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

// La roulette è un gioco "number", non virtual: la pagina vera è
// /numbers/roulette. Questo indirizzo resta solo per i link già in giro e
// rimanda alla nuova rotta mantenendo i parametri (init_code, skin, ...).
export default function RouletteRedirect() {
  const router = useRouter()

  useEffect(() => {
    router.replace(`/numbers/roulette${window.location.search}`)
  }, [router])

  return null
}
