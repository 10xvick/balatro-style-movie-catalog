import { useEffect, useState } from 'react';
import { Card } from '../gfx/Card';
import { EDITIONS, edition, fmtRt } from '../lib/scoring';
import { gCol, gName } from '../lib/theme';
import { fetchOffers } from '../lib/jw';
import type { Offers } from '../lib/jw';
import type { Title } from '../lib/types';
import { addWatch, inHist, inWatch, markWatched, removeWatch, unwatch, useStore } from '../lib/store';
import { useInput } from '../lib/input';
import { sfx } from '../lib/audio';
import { Btn, Hints, Modal } from './kit';

export function Detail({ t, onClose, onToast }: { t: Title; onClose: () => void; onToast?: (m: string) => void }) {
  const country = useStore((s) => s.s.country);
  const watch = useStore((s) => s.watch);
  const hist = useStore((s) => s.hist);
  const stashed = watch.some((w) => w.id === t.id);
  const seen = hist.some((w) => w.id === t.id);
  const [offers, setOffers] = useState<Offers | null | 'err'>(null);
  const ed = edition(t);

  useEffect(() => {
    let live = true;
    setOffers(null);
    fetchOffers(t.id, country).then((o) => live && setOffers(o)).catch(() => live && setOffers('err'));
    return () => {
      live = false;
    };
  }, [t.id, country]);

  const toggleStash = () => {
    if (inWatch(t.id)) { removeWatch([t.id]); onToast?.('Removed from Watchlist'); sfx('untap'); }
    else { addWatch([t]); onToast?.('Saved to Watchlist'); sfx('coin'); }
  };
  const toggleSeen = () => {
    if (inHist(t.id)) { unwatch([t.id]); onToast?.('Removed from History'); sfx('untap'); }
    else { markWatched([t]); onToast?.('Marked as watched'); sfx('coin'); }
  };
  const open = () => {
    if (t.u) window.open('https://www.justwatch.com' + t.u, '_blank', 'noopener');
  };

  useInput((a) => {
    if (a === 'back' || a === 'info') { sfx('back'); onClose(); }
    else if (a === 'stash') toggleStash();
    else if (a === 'ok' || a === 'play') toggleSeen();
    else if (a === 'sort') open();
  });

  const list = (label: string, a: string[], c: string) =>
    a.length > 0 && (
      <div className="orow">
        <b style={{ background: c }}>{label}</b>
        <span>{a.join(', ')}</span>
      </div>
    );

  return (
    <Modal onClose={onClose} className="detail">
      <div className="dcard">
        <Card t={t} tilt size={332} className="big" />
        {ed && (
          <div className="edbadge" data-ed={ed}>
            {EDITIONS[ed].name} · {EDITIONS[ed].desc}
          </div>
        )}
      </div>
      <div className="dinfo">
        <h2>{t.t}</h2>
        <div className="dmeta">
          <span className="chipb c-blue">IMDb {t.r > 0 ? t.r.toFixed(1) : 'n/a'}</span>
          {t.y > 0 && <span className="chipb c-orange">{t.y}</span>}
          {t.rt > 0 && <span className="chipb c-purple">{fmtRt(t.rt)}</span>}
          <span className="chipb c-grey">{t.k === 'S' ? 'TV Show' : 'Movie'}</span>
        </div>
        <div className="dmeta">
          {t.g.map((g) => (
            <span key={g} className="gtag lg" style={{ background: gCol(g) }}>{gName(g)}</span>
          ))}
        </div>
        <div className="inset dtext scroll">{t.d || 'No description available.'}</div>
        <div className="inset offers">
          <div className="ohead">WHERE TO WATCH ({country})</div>
          {offers === null && <div className="dim">Searching the cinema…</div>}
          {offers === 'err' && <div className="dim">Offers unavailable offline.</div>}
          {offers && offers !== 'err' && (
            <>
              {list('STREAM', offers.stream, '#4bc292')}
              {list('FREE', offers.free, '#009dff')}
              {list('RENT', offers.rent, '#fda200')}
              {list('BUY', offers.buy, '#fe5f55')}
              {!offers.stream.length && !offers.free.length && !offers.rent.length && !offers.buy.length && <div className="dim">Not available in this region.</div>}
            </>
          )}
        </div>
        <div className="dbtns">
          <Btn tone={seen ? 'grey' : 'blue'} onClick={toggleSeen}>{seen ? 'Unwatch' : 'Watched'}</Btn>
          <Btn tone={stashed ? 'red' : 'green'} onClick={toggleStash}>{stashed ? 'Unstash' : 'Stash'}</Btn>
          <Btn tone="gold" onClick={open} disabled={!t.u}>JustWatch ↗</Btn>
          <Btn tone="orange" onClick={onClose}>Back</Btn>
        </div>
        <Hints items={[['Enter', 'Watched'], ['G', 'Stash'], ['R', 'Open'], ['Esc', 'Back']]} />
      </div>
    </Modal>
  );
}
