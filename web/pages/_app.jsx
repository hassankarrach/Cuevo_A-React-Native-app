import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect } from 'react';
import '../src/styles.css';

export default function Cuevo({ Component, pageProps }) {
  const router = useRouter();
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (window.location.pathname === '/' && /^(home|rooms|playlists|profile|settings|help|subscription|search(?:\?.*)?|(?:room|playlist)\/[\da-f-]{36})$/i.test(hash)) {
      void router.replace(hash === 'home' ? '/' : '/' + hash);
    }
  }, [router.isReady]);
  return <><Head><title>Cuevo — Music rooms</title><meta name="description" content="Discover Cuevo music rooms and vote for what plays next." /></Head><Component {...pageProps} /></>;
}
