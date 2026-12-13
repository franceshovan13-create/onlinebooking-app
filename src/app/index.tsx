import { useEffect, useState } from 'react';
import { loadScheme } from '../ui/scheme';

// Entry point (this is the only file Expo Router treats as a page).
//
// The colour scheme must be settled before any screen module loads, because
// screens build their StyleSheets from theme.ts when they are first imported.
// So this file imports only scheme.ts, waits for the saved choice, and then
// requires the real root (src/screens/Root.tsx).
export default function Index() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    loadScheme().finally(() => setReady(true));
  }, []);

  if (!ready) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Root } = require('../screens/Root') as typeof import('../screens/Root');
  return <Root />;
}
