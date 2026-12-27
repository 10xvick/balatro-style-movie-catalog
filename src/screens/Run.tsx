import { useCallback, useEffect, useRef, useState } from 'react';
import { Card } from '../gfx/Card';
import { Pile } from '../lib/decks';
import type { DeckDef } from '../lib/decks';
import { BLINDS, BOSS, evalHand, fmtNum, target } from '../lib/scoring';
import { addStats, addWatch, getState, markWatched, removeWatch, useStore } from '../lib/store';
import type { Title } from '../lib/types';
import { sfx } from '../lib/audio';
import { useHintMode, useInput } from '../lib/input';
import { BACKS } from '../lib/theme';
import { Hand } from '../ui/Hand';
import { Detail } from '../ui/Detail';
import { Btn, Hints, MenuList, Modal, Toast, useCountUp, useSize } from '../ui/kit';
import type { Tone } from '../ui/kit';
import { OptionsPanel } from './Options';

interface PC {
  t: Title;
  pop?: number;
  fx?: string;
  fxk?: 'c' | 'm';
  leaving?: boolean;
}

const SORTS: { n: string; f: (a: Title, b: Title) => number }[] = [
  { n: 'IMDb score', f: (a, b) => b.r - a.r },
  { n: 'Year (new first)', f: (a, b) => b.y - a.y },
  { n: 'Title A–Z', f: (a, b) => a.t.localeCompare(b.t) },
  { n: 'Runtime (short first)', f: (a, b) => (a.rt || 999) - (b.rt || 999) },
];

const HANDS = 4;
const DISCARDS = 3;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function Run({ def, query, onExit, onRestart }: { def: DeckDef; query?: string; onExit: () => void; onRestart: () => void }) {
  const S = useStore((s) => s.s);
  const rogue = S.rules === 'rogue';
  const hintMode = useHintMode();
  const pile = useRef<Pile | null>(null);
  const [hand, setHand] = useState<Title[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [cur, setCur] = useState(-1);
  const [played, setPlayed] = useState<PC[]>([]);
  const [info, setInfo] = useState<Title | null>(null);
  const [menu, setMenu] = useState<null | 'pause' | 'options'>(null);
  const [busy, setBusy] = useState(true);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [hud, setHud] = useState({ name: '', chips: 0, mult: 0 });
  const [score, setScore] = useState(0);
  const [rnd, setRnd] = useState({ ante: 1, blind: 0, hands: HANDS, discards: DISCARDS });
  const [sess, setSess] = useState({ watched: 0, skipped: 0, saved: 0 });
  const [sortI, setSortI] = useState(-1);
  const [toast, setToast] = useState<{ m: string; tone: Tone } | null>(null);
  const [banner, setBanner] = useState<null | { win: boolean; gain: number }>(null);
  const tt = useRef(0);
  const [zoneRef, zone] = useSize<HTMLDivElement>();

  const goal = target(rnd.ante, rnd.blind);
  const shownScore = useCountUp(score);

  const flash = useCallback((m: string, tone: Tone = 'blue') => {
    setToast({ m, tone });
    clearTimeout(tt.current);
    tt.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // ---- boot the draw pile
  useEffect(() => {
    let dead = false;
    const s = getState().s;
    const p = new Pile(def, s.country, s.low ? 14 : 20, s.hide, query);
    pile.current = p;
    (async () => {
      setFetching(true);
      await p.refill(s.hand);
      if (dead) return;
      setFetching(false);
      setHand(p.take(s.hand));
      setLoading(false);
      setBusy(false);
      if (p.offline) flash('Offline · using bundled deck', 'orange');
      if (p.size < 10 && !p.done) void p.refill(14);
    })();
    return () => {
      dead = true;
      clearTimeout(tt.current);
      pile.current = null;
    };
  }, [def.id, query]); // eslint-disable-line react-hooks/exhaustive-deps

  const draw = async (base: Title[]) => {
    const p = pile.current;
    if (!p) return base;
    const need = getState().s.hand - base.length;
    if (need <= 0) {
      setHand(base);
      return base;
    }
    if (p.size < need && !p.done) {
      setFetching(true);
      await p.refill(need);
      setFetching(false);
      if (!pile.current) return base;
    }
    const got = p.take(need);
    if (got.length) sfx('deal');
    const next = [...base, ...got];
    setHand(next);
    if (p.size < 10 && !p.done) void p.refill(14);
    return next;
  };

  const chosenOf = () => hand.filter((t) => sel.includes(t.id));

  const toggle = (id: string, i: number) => {
    if (busy) return;
    setCur(i);
    if (sel.includes(id)) {
      sfx('untap');
      setSel(sel.filter((x) => x !== id));
    } else if (sel.length >= S.limit) {
      sfx('deny');
      flash(`Max ${S.limit} cards per hand`, 'red');
    } else {
      sfx('tap', sel.length);
      setSel([...sel, id]);
    }
  };

  const dropCards = async (ids: string[]) => {
    setBusy(true);
    const remaining = hand.filter((t) => !ids.includes(t.id));
    setSel([]);
    setCur(-1);
    setHand(remaining);
    await wait(180);
    await draw(remaining);
    setBusy(false);
  };

  const play = async () => {
    if (busy) return;
    if (!sel.length) {
      sfx('deny');
      flash('Select 1–' + S.limit + ' cards first', 'red');
      return;
    }
    if (rogue && rnd.hands <= 0) return;
    setBusy(true);
    const chosen = chosenOf();
    const remaining = hand.filter((t) => !sel.includes(t.id));
    setSel([]);
    setCur(-1);
    setHand(remaining);
    setPlayed(chosen.map((t) => ({ t })));
    const ev = evalHand(chosen);
    let chips = ev.chips, mult = ev.mult;
    setHud({ name: ev.name, chips, mult });
    sfx('flip');
    await wait(520);
    const fast = getState().s.low;
    for (let i = 0; i < chosen.length; i++) {
      const st = ev.steps[i];
      chips += st.chips;
      setPlayed((pl) => pl.map((c, j) => (j === i ? { ...c, pop: (c.pop || 0) + 1, fx: `+${st.chips}`, fxk: 'c' } : c)));
      setHud((h) => ({ ...h, chips }));
      sfx('chip', i);
      await wait(fast ? 230 : 340);
      if (st.mult || st.x > 1) {
        mult = (mult + st.mult) * st.x;
        const label = st.x > 1 ? `X${st.x}` : `+${st.mult}`;
        setPlayed((pl) => pl.map((c, j) => (j === i ? { ...c, pop: (c.pop || 0) + 1, fx: label, fxk: 'm' } : c)));
        setHud((h) => ({ ...h, mult: Math.round(mult * 10) / 10 }));
        sfx('mult');
        await wait(fast ? 260 : 380);
      }
    }
    await wait(280);
    const gain = Math.round(chips * mult);
    setScore((s) => s + gain);
    sfx('coin');
    await wait(700);
    markWatched(chosen);
    addStats({ best: gain, total: gain });
    setSess((s) => ({ ...s, watched: s.watched + chosen.length }));
    setPlayed((pl) => pl.map((c) => ({ ...c, leaving: true, fx: undefined })));
    await wait(420);
    setPlayed([]);
    setHud({ name: '', chips: 0, mult: 0 });
    const hl = rnd.hands - 1;
    if (rogue) setRnd((r) => ({ ...r, hands: hl }));
    await draw(remaining);
    if (rogue) {
      const total = score + gain;
      if (total >= goal) {
        sfx('win');
        addStats({ ante: rnd.ante });
        setBanner({ win: true, gain: total });
        return;
      }
      if (hl <= 0) {
        sfx('lose');
        setBanner({ win: false, gain: total });
        return;
      }
    }
    setBusy(false);
  };

  const discard = async () => {
    if (busy) return;
    if (!sel.length) {
      sfx('deny');
      flash('Select cards to skip', 'red');
      return;
    }
    if (rogue && rnd.discards <= 0) {
      sfx('deny');
      flash('No discards left', 'red');
      return;
    }
    sfx('back');
    setSess((s) => ({ ...s, skipped: s.skipped + sel.length }));
    addStats({ discards: sel.length });
    if (rogue) setRnd((r) => ({ ...r, discards: r.discards - 1 }));
    await dropCards(sel);
  };

  const stash = async () => {
    if (busy) return;
    const ts = sel.length ? chosenOf() : cur >= 0 && hand[cur] ? [hand[cur]] : [];
    if (!ts.length) {
      sfx('deny');
      flash('Pick a card to stash', 'red');
      return;
    }
    sfx('coin');
    if (def.kind === 'watch') {
      removeWatch(ts.map((t) => t.id));
      flash(`Removed ${ts.length} from Watchlist`, 'orange');
    } else {
      addWatch(ts);
      setSess((s) => ({ ...s, saved: s.saved + ts.length }));
      flash(`Stashed ${ts.length} in Watchlist`, 'green');
    }
    await dropCards(ts.map((t) => t.id));
  };

  const sort = () => {
    if (busy || hand.length < 2) return;
    const i = (sortI + 1) % SORTS.length;
    setSortI(i);
    sfx('flip');
    setHand(hand.slice().sort(SORTS[i].f));
    flash('Sorted: ' + SORTS[i].n, 'orange');
  };

  const openInfo = (t?: Title) => {
    const x = t || (cur >= 0 ? hand[cur] : chosenOf()[0] || hand[0]);
    if (x) {
      sfx('flip');
      setInfo(x);
    }
  };

  const nextBlind = () => {
    sfx('click');
    setBanner(null);
    setScore(0);
    setRnd((r) => (r.blind >= 2 ? { ante: r.ante + 1, blind: 0, hands: HANDS, discards: DISCARDS } : { ...r, blind: r.blind + 1, hands: HANDS, discards: DISCARDS }));
    setBusy(false);
  };
  const retry = () => {
    sfx('click');
    setBanner(null);
    setScore(0);
    setRnd((r) => ({ ...r, hands: HANDS, discards: DISCARDS }));
    setBusy(false);
  };

  // ---- input (keyboard / gamepad)
  const n = hand.length;
  useInput(
    (a) => {
      if (a === 'left') setCur((c) => (c <= 0 ? 0 : c - 1));
      else if (a === 'right') setCur((c) => Math.min(n - 1, c + 1));
      else if (a === 'up' || a === 'select') {
        if (cur < 0 && n) setCur(0);
        else if (cur >= 0 && hand[cur]) {
          if (a === 'up' && sel.includes(hand[cur].id)) return;
          toggle(hand[cur].id, cur);
        }
      } else if (a === 'down') {
        if (cur >= 0 && hand[cur] && sel.includes(hand[cur].id)) toggle(hand[cur].id, cur);
      } else if (a === 'ok') {
        if (sel.length) void play();
        else if (cur >= 0 && hand[cur]) toggle(hand[cur].id, cur);
      } else if (a === 'play') void play();
      else if (a === 'discard') void discard();
      else if (a === 'stash') void stash();
      else if (a === 'sort') sort();
      else if (a === 'info') openInfo();
      else if (a === 'back') {
        sfx('click');
        setMenu('pause');
      }
    },
    !info && !menu && !banner,
  );

  const blindTone = rogue ? (['blue', 'orange', 'red'] as Tone[])[rnd.blind] : 'blue';
  const blindName = rogue ? (rnd.blind === 2 ? BOSS[(rnd.ante - 1) % BOSS.length] : BLINDS[rnd.blind]) : def.name;
  const deckCol = S.back >= 0 ? S.back : def.col;
  const [b1] = BACKS[deckCol];
  const pileCount = pile.current ? `${pile.current.size}${pile.current.done ? '' : '+'}` : '…';
  const empty = !loading && !fetching && hand.length === 0 && !played.length && !banner;

  const pcw = Math.max(40, Math.min((zone.h * 0.9 * 5) / 7, (zone.w / Math.max(played.length, 1)) * 0.92 / 1.05, 15 * 16));

  return (
    <div className={`run ${S.juice ? 'juice' : ''}`} style={{ ['--act-h' as string]: '4.4rem' }}>
      <aside className="side">
        <div className="panel blindp">
          <div className={`bhead b-${blindTone}`} style={!rogue ? { background: b1 } : undefined}>
            <span className="btoken" />
            <span className="bname">{blindName}</span>
          </div>
          <div className="inset btarget">
            {rogue ? (
              <>
                <span className="small">Score at least</span>
                <b className="red">{fmtNum(goal)}</b>
              </>
            ) : (
              <>
                <span className="small">Casual · endless</span>
                <b className="gold">{S.country}</b>
              </>
            )}
          </div>
        </div>
        <div className="panel scorep">
          <span className="lbl">Round{" "}<br />score</span>
          <div className="inset big">{fmtNum(shownScore)}</div>
        </div>
        <div className="panel handp">
          <div className="hname">{hud.name || (sel.length ? `${sel.length} selected` : '\u00a0')}</div>
          <div className="calc">
            <div className="cbox blue">{hud.chips || (sel.length ? '' : 0)}</div>
            <span className="x">×</span>
            <div className="cbox red">{hud.mult || (sel.length ? '' : 0)}</div>
          </div>
        </div>
        <div className="panel mini mhands">
          <span className="lbl">{rogue ? 'Hands' : 'Watched'}</span>
          <div className="inset num blue">{rogue ? rnd.hands : sess.watched}</div>
        </div>
        <div className="panel mini mdisc">
          <span className="lbl">{rogue ? 'Discards' : 'Skipped'}</span>
          <div className="inset num red">{rogue ? rnd.discards : sess.skipped}</div>
        </div>
        <div className="panel mini mante">
          <span className="lbl">{rogue ? 'Ante' : 'Saved'}</span>
          <div className="inset num orange">{rogue ? `${rnd.ante}/8` : sess.saved}</div>
        </div>
        <div className="panel mini mdeck">
          <span className="lbl">Deck</span>
          <div className="inset num">{pileCount}</div>
        </div>
      </aside>

      <section className="board">
        <div className="zone" ref={zoneRef}>
          <div className="played" style={{ ['--cw' as string]: pcw + 'px' }}>
            {played.map((c) => (
              <div key={c.t.id} className={`pc ${c.pop ? 'pop-' + (c.pop % 2) : ''} ${c.leaving ? 'leaving' : ''}`}>
                <Card t={c.t} />
                {c.fx && (
                  <div key={c.fx + c.pop} className={`fl ${c.fxk}`}>
                    {c.fx}
                  </div>
                )}
              </div>
            ))}
          </div>
          {(loading || fetching) && !hand.length && (
            <div className="shuffle">
              <span>S</span><span>H</span><span>U</span><span>F</span><span>F</span><span>L</span><span>I</span><span>N</span><span>G</span>
              <small>Fetching titles from JustWatch…</small>
            </div>
          )}
          {empty && (
            <div className="panel emptyp">
              <h3>Deck exhausted!</h3>
              <p>
                {def.kind === 'watch' ? 'Your watchlist is empty.' : def.kind === 'hist' ? 'You have no watch history yet.' : 'No more cards to draw.'}
              </p>
              <Btn tone="orange" onClick={onExit}>Change deck</Btn>
            </div>
          )}
          {hand.length > 0 && !busy && !sel.length && cur < 0 && hintMode === 'touch' && <div className="tiphint">Tap a card · drag to reorder</div>}
        </div>

        <div className="acts">
          <Btn tone="blue" big disabled={busy || !sel.length || (rogue && rnd.hands <= 0)} onClick={play}>Play Hand</Btn>
          <Btn tone="orange" disabled={busy || hand.length < 2} onClick={sort}>Sort</Btn>
          <Btn tone="green" disabled={busy || (!sel.length && cur < 0)} onClick={stash}>{def.kind === 'watch' ? 'Remove' : 'Stash'}</Btn>
          <Btn tone="red" big disabled={busy || !sel.length || (rogue && rnd.discards <= 0)} onClick={discard}>Discard</Btn>
          <Btn tone="grey" small onClick={() => setMenu('pause')}>☰</Btn>
        </div>

        <Hand
          cards={hand}
          sel={sel}
          cur={cur}
          busy={busy && played.length > 0}
          showCur={hintMode !== 'touch'}
          pileCount={pileCount}
          deckCol={deckCol}
          deckPat={def.pat}
          onTap={toggle}
          onHover={(i) => !busy && setCur(i)}
          onReorder={setHand}
          onInfo={(t) => openInfo(t)}
        />
        {!info && !menu && !banner && <Hints
          items={[['←→', 'Move'], ['Space', 'Select'], ['Enter', 'Play'], ['F', 'Discard'], ['G', 'Stash'], ['R', 'Sort'], ['I', 'Info'], ['Esc', 'Menu']]}
        />}
      </section>

      <Toast msg={toast?.m ?? null} tone={toast?.tone} />
      {info && <Detail t={info} onClose={() => setInfo(null)} onToast={(m) => flash(m, 'green')} />}

      {menu === 'pause' && (
        <Modal onClose={() => setMenu(null)} className="pause">
          <h2 className="mtitle">Paused</h2>
          <MenuList
            onBack={() => { sfx('back'); setMenu(null); }}
            rows={[
              { key: 'r', label: 'Resume', tone: 'blue', onOk: () => setMenu(null) },
              { key: 'o', label: 'Options', tone: 'orange', onOk: () => setMenu('options') },
              { key: 'n', label: 'New run', tone: 'green', onOk: onRestart },
              { key: 'q', label: 'Change deck', tone: 'red', onOk: onExit },
            ]}
          />
        </Modal>
      )}
      {menu === 'options' && (
        <Modal onClose={() => setMenu('pause')} className="optm">
          <OptionsPanel onClose={() => setMenu('pause')} />
        </Modal>
      )}

      {banner && (
        <Modal className="banner">
          <div className={`bn ${banner.win ? 'win' : 'lose'}`}>{banner.win ? 'Blind Defeated!' : 'Out of hands'}</div>
          <div className="panel bnp">
            <div>Round score <b className="gold">{fmtNum(banner.gain)}</b></div>
            <div>Goal <b className="red">{fmtNum(goal)}</b></div>
            {banner.win && rnd.blind === 2 && <div className="gold">Ante {rnd.ante} cleared!</div>}
          </div>
          <div className="dbtns">
            {banner.win ? <Btn tone="green" big onClick={nextBlind}>Next blind</Btn> : <Btn tone="blue" big onClick={retry}>Retry blind</Btn>}
            <Btn tone="orange" onClick={onExit}>Quit</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
