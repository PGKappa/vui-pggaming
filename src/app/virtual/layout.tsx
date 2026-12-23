'use client'

import { preloadBettingSlip } from '@/virtual-components/lazy-components'
import Navbar from '@/virtual-components/navbar'
import { Toaster } from '@/virtual-components/ui/sonner'
import BetsContextProvider from '@/virtual-contexts/bets-context'
import RootContextProvider from '@/virtual-contexts/root-context'
import SkinProvider, { SkinContext } from '@/virtual-contexts/skin-context'
import { Inter } from 'next/font/google'
import { useContext, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import '../globals.css'
import '../../virtual-lib/i18n'

// font della cassa retail, usato dalla schedina per essere identica.
// Geist e Geist Mono sono stati tolti: le loro variabili CSS non erano usate
// da nessuna parte (il testo usa Arial, font-mono lo stack di sistema), ma
// next/font li precaricava comunque a ogni apertura.
const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
})

const metadata = {
  title: 'PG Gaming',
  description: 'Gaming platform',
}

function AppContent({ children }: { children: React.ReactNode }) {
  const [skin] = useContext(SkinContext)

  // codice della schedina (caricato a parte) scaricato subito, in parallelo
  // alla chiamata della cassa: quando la pagina è pronta lo è anche lei
  useEffect(() => {
    if (window.matchMedia('(min-width: 1280px)').matches) preloadBettingSlip()
  }, [])

  return (
    <body
      className={`${inter.variable} ${skin} flex h-screen flex-col antialiased`}
    >
      <main className="flex-1">
        {/* la navbar sta dentro il provider per leggere i prossimi eventi
            (timer di inizio gara accanto a ogni disciplina) */}
        <RootContextProvider
          header={
            <header className="mx-auto w-full max-w-[120rem]">
              <Navbar />
            </header>
          }
        >
          <BetsContextProvider>{children}</BetsContextProvider>
        </RootContextProvider>
      </main>

      <Toaster
        position={
          typeof window !== 'undefined' && window.innerWidth >= 1280
            ? 'top-right'
            : 'top-center'
        }
      />
    </body>
  )
}

// Layout unico per tutte le discipline: con un layout radice per gruppo
// (cani, cavalli, calcio) Next.js ricaricava l'intera pagina a ogni cambio di
// disciplina. Così provider, dati in cache e schedina restano montati.
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { i18n } = useTranslation()

  return (
    // thin-scrollbar: barra di scorrimento della pagina sottile, come quella
    // degli ultimi risultati. virtual-root: font base che scala con la
    // larghezza (misure in rem, vedi globals.css)
    <html lang={i18n.language} className="virtual-root thin-scrollbar">
      <head>
        <title>{metadata.title}</title>
        <meta name="description" content={metadata.description} />
      </head>
      <SkinProvider>
        <AppContent>{children}</AppContent>
      </SkinProvider>
    </html>
  )
}
