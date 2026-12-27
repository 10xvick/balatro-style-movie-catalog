import { useEffect, useMemo, useState } from 'react';
import { Background } from './gfx/Background';
import { allDecks } from './lib/decks';
import type { DeckDef } from './lib/decks';
import { installInput } from './lib/input';
import { getState, useStore } from './lib/store';
import { BACKS, SCREEN_BG, THEMES, hexShade } from './lib/theme';
import { Builder } from './screens/Builder';
import { Collection } from './screens/Collection';
import { Decks } from './screens/Decks';
import { OptionsPanel } from './screens/Options';
import { Run } from './screens/Run';
import { Title } from './screens/Title';

type Screen = 'title' | 'decks' | 'run' | 'collection' | 'options' | 'builder';

installInput();

export default function App() {
  const S = useStore((s) => s.s);
  const [scr, setScr] = useState<Screen>('title');
  const [deck, setDeck] = useState<DeckDef | null>(null);
  const [query, setQuery] = useState('');
  const [runKey, setRunKey] = useState(0);
  const [editId, setEditId] = useState<string | undefined>();

  // pause the whole page's animations when hidden (saves battery / memory churn)
  useEffect(() => {
    const f = () => document.documentElement.classList.toggle('paused', document.hidden);
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  const colors = useMemo<[string, string, string]>(() => {
    const th = THEMES[S.theme]?.c;
    if (th) return th;
    if (scr === 'run' && deck) {
      const c = BACKS[S.back >= 0 ? S.back : deck.col][0];
      return [hexShade(c, 0.8), hexShade(c, 0.38), '#101a1c'];
    }
    if (scr === 'collection') return ['#2f9e73', '#1a5c70', '#10201f'];
    return SCREEN_BG;
  }, [S.theme, S.back, scr, deck]);

  const startRun = (d: DeckDef, q?: string) => {
    setDeck(d);
    setQuery(q || '');
    setRunKey((k) => k + 1);
    setScr('run');
  };

  return (
    <div className={`app ${S.low ? 'low' : ''} ${S.juice ? '' : 'nojuice'}`} style={{ ['--crt' as string]: S.crt }}>
      <Background colors={colors} />
      {scr === 'title' && <Title onPlay={() => setScr('decks')} onCollection={() => setScr('collection')} onOptions={() => setScr('options')} />}
      {scr === 'decks' && (
        <Decks
          onPlay={startRun}
          onBack={() => setScr('title')}
          onBuild={(id) => {
            setEditId(id);
            setScr('builder');
          }}
        />
      )}
      {scr === 'builder' && (
        <Builder
          editId={editId}
          onCancel={() => setScr('decks')}
          onDone={(id, play) => {
            if (play) {
              const d = allDecks(getState().s).find((x) => x.id === id);
              if (d) return startRun(d);
            }
            setScr('decks');
          }}
        />
      )}
      {scr === 'run' && deck && (
        <Run key={runKey} def={deck} query={query} onExit={() => setScr('decks')} onRestart={() => setRunKey((k) => k + 1)} />
      )}
      {scr === 'collection' && <Collection onBack={() => setScr('title')} />}
      {scr === 'options' && (
        <div className="scr center">
          <div className="optm modal"><OptionsPanel onClose={() => setScr('title')} /></div>
        </div>
      )}
      {S.crt > 0 && <div className="crt" />}
    </div>
  );
}
