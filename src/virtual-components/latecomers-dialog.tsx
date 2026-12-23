import { UpcomingRace } from '@/virtual-lib/types'
import { getRacerColors } from '@/virtual-lib/utils'
import { t } from 'i18next'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'

type LatecomersDialogProps = {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  raceInfo: UpcomingRace | undefined
  discipline: 'DOGS' | 'DOGS8' | 'HORSES'
}

export default function LatecomersDialog({
  isOpen,
  onOpenChange,
  raceInfo,
  discipline,
}: LatecomersDialogProps) {
  const formatRacers = (racers: number[]) => {
    return racers.map((racerNumber) => {
      return (
        <div key={racerNumber} className="flex shrink-0 items-center">
          <div
            className="flex size-7 items-center justify-center rounded text-lg font-bold sm:size-8 sm:text-xl"
            style={getRacerColors(racerNumber, discipline).style}
          >
            {racerNumber}
          </div>
        </div>
      )
    })
  }

  // Prepara i dati per la tabella
  const latecomersData: Array<{
    market: string
    racers: number[]
    delay: number
  }> = []

  if (raceInfo?.latecomers) {
    if (raceInfo.latecomers.winner?.racers?.length > 0) {
      latecomersData.push({
        market: t('winner'),
        racers: raceInfo.latecomers.winner.racers,
        delay: raceInfo.latecomers.winner.delay,
      })
    }

    if (raceInfo.latecomers.exacta?.racers?.length > 0) {
      latecomersData.push({
        market: t('exacta'),
        racers: raceInfo.latecomers.exacta.racers,
        delay: raceInfo.latecomers.exacta.delay,
      })
    }

    if (raceInfo.latecomers.trifecta?.racers?.length > 0) {
      latecomersData.push({
        market: t('trifecta'),
        racers: raceInfo.latecomers.trifecta.racers,
        delay: raceInfo.latecomers.trifecta.delay,
      })
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl border-0 bg-accent p-0">
        {/* Header */}
        <DialogHeader className="flex h-14 flex-row items-center justify-center bg-accent px-6 text-white">
          <DialogTitle className="text-center text-lg font-bold uppercase text-white">
            {t('latecomers')}
          </DialogTitle>
        </DialogHeader>

        {/* Content */}
        <div className="bg-white">
          {latecomersData.length > 0 ? (
            <Table>
              <TableHeader className="h-12 bg-gray-200 uppercase">
                <TableRow>
                  <TableHead className="w-1/3 border-r border-gray-300 text-center text-md font-bold text-black">
                    {t('market')}
                  </TableHead>
                  <TableHead className="w-1/3 border-r border-gray-300 text-center text-md font-bold text-black">
                    {t('result')}
                  </TableHead>
                  <TableHead className="w-1/3 text-center text-md font-bold text-black">
                    {t('delay')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {latecomersData.map((item, index) => (
                  <TableRow key={index} className="border-b border-gray-200">
                    <TableCell className="border-r border-gray-300 px-2 py-4 text-center text-md font-medium text-black sm:p-4">
                      {item.market}
                    </TableCell>
                    <TableCell className="border-r border-gray-300 px-2 py-4 sm:p-4">
                      {/* sempre su una riga, in ordine come su desktop; su
                          telefono la cella è divisa in 3 parti uguali, così
                          le pettorine sono equidistanti e allineate tra le righe */}
                      <div className="grid grid-cols-3 justify-items-center sm:ml-[0.9375rem] sm:flex sm:flex-nowrap sm:justify-start sm:gap-4">
                        {formatRacers(item.racers)}
                      </div>
                    </TableCell>
                    <TableCell className="px-2 py-4 text-center text-md font-bold text-black sm:p-4">
                      {item.delay}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="bg-white p-8 text-center text-muted-foreground">
              {raceInfo ? t('no_latecomers') : `${t('loading')}...`}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
