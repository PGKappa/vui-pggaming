'use client'
// Pannello delle statistiche, dalla skin /mobile/ di pg-roulette
// (statistiche.css): colori, pari/dispari, dozzine, ultimi numeri, metà,
// metà per colore, settori A-F, numeri caldi e freddi.

import {
  colorOf,
  labelOf,
  Latecomer,
  SECTORS,
  Share,
  TableStats,
} from '@/virtual-lib/roulette'
import { cn } from '@/virtual-lib/utils'
import { t } from 'i18next'
import { memo, ReactNode } from 'react'

export const COLOR_CLASS = {
  red: 'rosso',
  black: 'nero',
  green: 'verde',
} as const

// ------------------------------------------------------------ statistiche

/** Percentuale dentro la barra; lo zero si scrive sempre. */
function Bar({
  share,
  className,
  always,
}: {
  share: Share
  className?: string
  always?: boolean
}) {
  return (
    <i
      className={cn(className, share.percent < 15 && 'stretta')}
      style={{ width: `${share.percent}%` }}
    >
      {always || share.percent >= 4 ? `${Math.round(share.percent)}%` : ''}
    </i>
  )
}

function RouletteStats({
  stats,
  latecomers,
}: {
  stats: TableStats
  /** ritardatari dal DB; senza, la colonna mostra i freddi dell'intervallo */
  latecomers?: Latecomer[]
}) {
  const ball = (pocket: number, extra?: ReactNode) => (
    <span key={pocket} className={COLOR_CLASS[colorOf(pocket)]}>
      {labelOf(pocket)}
      {extra}
    </span>
  )
  // nessuna estrazione ancora (canale nuovo o inizio giornata): un messaggio
  // invece di barre vuote e numeri "freddi" a 0
  if (stats.draws === 0) {
    return (
      <section className="statistiche">
        <p className="vuote">{t('roulette_no_draws')}</p>
      </section>
    )
  }
  return (
    <section className="statistiche">
      <div className="riquadro">
        <div className="due-colonne">
          <div>
            <h3>{t('roulette_colors')}</h3>
            <div className="barra-colori">
              <Bar share={stats.colors.red} className="rosso" />
              <Bar share={stats.colors.green} className="verde" always />
              <Bar share={stats.colors.black} className="nero" />
            </div>
            <h3>
              <span>{t('roulette_even')}</span>
              <span>{t('roulette_odd')}</span>
            </h3>
            <div className="barra-doppia">
              <Bar share={stats.parity.even} />
              <Bar share={stats.parity.odd} className="secondo" />
            </div>
          </div>
          <div>
            <h3>{t('roulette_dozens')}</h3>
            {stats.dozens.map((share, i) => (
              <div className="riga-stat" key={i}>
                <span>{`${i * 12 + 1}-${i * 12 + 12}`}</span>
                <i>
                  <b style={{ width: `${share.percent}%` }} />
                </i>
                <em>{Math.round(share.percent)}%</em>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="riquadro">
        <h3>
          <span>{t('roulette_low')}</span>
          <span>{t('roulette_high')}</span>
        </h3>
        <div className="barra-doppia">
          <Bar share={stats.halves.low} />
          <Bar share={stats.halves.high} className="secondo" />
        </div>
        <div className="due-colonne">
          <div>
            <h3>
              <span>{t('roulette_reds_low')}</span>
              <span>{t('roulette_high')}</span>
            </h3>
            <div className="barra-doppia rossa">
              <Bar share={stats.colorHalves.red.low} />
              <Bar share={stats.colorHalves.red.high} className="secondo" />
            </div>
          </div>
          <div>
            <h3>
              <span>{t('roulette_blacks_low')}</span>
              <span>{t('roulette_high')}</span>
            </h3>
            <div className="barra-doppia nera">
              <Bar share={stats.colorHalves.black.low} />
              <Bar share={stats.colorHalves.black.high} className="secondo" />
            </div>
          </div>
        </div>
        <h3>{t('roulette_sectors')}</h3>
        <div className="settori">
          {SECTORS.map((name, i) => (
            <div key={name}>
              <b>{name}</b>
              <em>{Math.round(stats.sectors[i].percent)}%</em>
            </div>
          ))}
        </div>
      </div>

      <div className="riquadro caldi-freddi">
        <div>
          <h3>
            <span>
              <span className="caldo">&#9650;</span> {t('roulette_hot')}
            </span>
          </h3>
          <div className="colonna">
            {stats.hot.map((f) =>
              ball(f.pocket, <small key="n">{f.count}×</small>),
            )}
          </div>
        </div>
        {latecomers && latecomers.length > 0 ? (
          <div>
            <h3>
              <span>
                <span className="freddo">&#9660;</span>{' '}
                {t('roulette_latecomers')}
              </span>
            </h3>
            <div className="colonna">
              {latecomers.map((l) =>
                ball(
                  l.pocket,
                  <small key="n">{t('roulette_delay', { n: l.delay })}</small>,
                ),
              )}
            </div>
          </div>
        ) : (
          <div>
            <h3>
              <span>
                <span className="freddo">&#9660;</span> {t('roulette_cold')}
              </span>
            </h3>
            <div className="colonna">
              {stats.cold.map((f) =>
                ball(f.pocket, <small key="n">{f.count}×</small>),
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

// si ridisegna solo quando cambiano le estrazioni (non a ogni secondo)
export default memo(
  RouletteStats,
  (a, b) =>
    (a.latecomers ?? []).map((l) => `${l.pocket}:${l.delay}`).join() ===
      (b.latecomers ?? []).map((l) => `${l.pocket}:${l.delay}`).join() &&
    a.stats.draws === b.stats.draws &&
    a.stats.hot.map((f) => `${f.pocket}:${f.count}`).join() ===
      b.stats.hot.map((f) => `${f.pocket}:${f.count}`).join() &&
    a.stats.colors.red.count === b.stats.colors.red.count &&
    a.stats.parity.even.count === b.stats.parity.even.count &&
    a.stats.cold.map((f) => f.pocket).join() ===
      b.stats.cold.map((f) => f.pocket).join(),
)
