import Link from 'next/link';
import { ArrowLeft, ArrowRight, Broadcast, Playlist, Users } from '@phosphor-icons/react';
import plusArtwork from '../../mobile/assets/illustrations/cuevo-plus-reaching.png';
import plusBadge from '../../mobile/assets/badges/cuevo-plus.png';
import heroArt from '../../mobile/assets/illustrations/cuevo-plus-duo.png';

const verifiedSeal = 'M50 2 C55.10 2 59.65 10.70 65.31 13.04 C70.96 15.39 80.33 12.45 83.94 16.06 C87.55 19.67 84.61 29.04 86.96 34.69 C89.30 40.35 98 44.90 98 50 C98 55.10 89.30 59.65 86.96 65.31 C84.61 70.96 87.55 80.33 83.94 83.94 C80.33 87.55 70.96 84.61 65.31 86.96 C59.65 89.30 55.10 98 50 98 C44.90 98 40.35 89.30 34.69 86.96 C29.04 84.61 19.67 87.55 16.06 83.94 C12.45 80.33 15.39 70.96 13.04 65.31 C10.70 59.65 2 55.10 2 50 C2 44.90 10.70 40.35 13.04 34.69 C15.39 29.04 12.45 19.67 16.06 16.06 C19.67 12.45 29.04 15.39 34.69 13.04 C40.35 10.70 44.90 2 50 2 Z';

export function AccountBadges({ verified, plusActive }) {
  return <span className="account-badges">
    {verified && <svg className="verified-badge" width="18" height="18" viewBox="0 0 100 100" role="img" aria-label="Verified email">
      <path d={verifiedSeal} fill="currentColor" />
      <path d="M29 50 L44 65 L72 36" fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
    </svg>}
    <Link className="plus-badge" href="/subscription" aria-label={plusActive ? 'Cuevo Plus subscriber' : 'Explore Cuevo Plus'} title={plusActive ? 'Cuevo Plus subscriber' : 'Explore Cuevo Plus'}>
      <img src={plusBadge.src} alt="" /><span>PLUS</span>
    </Link>
  </span>;
}

export function PlusBanner() {
  return <Link href="/subscription" className="home-hero plus-banner" aria-label="Cuevo Plus">
    <img className="plus-banner-art" src={heroArt.src} alt="" />
    <div className="home-hero-copy">
      <div className="plus-banner-label"><img src={plusBadge.src} alt="" /> CUEVO PLUS</div>
      <h1>Make room<br />for more music.</h1>
      <div className="plus-banner-action"><span className="hero-button">Explore Plus <ArrowRight weight="bold" size={17} /></span><strong>99 DH</strong></div>
    </div>
  </Link>;
}

const benefits = [
  [Playlist, 'More space for your playlists'],
  [Broadcast, 'More rooms to bring people together'],
  [Users, 'All the ways you already collaborate'],
];

export function PlusPage({ plan }) {
  return <section className="plus-page" aria-labelledby="plus-title">
    <Link className="back-link" href="/"><ArrowLeft weight="bold" size={18} /> Home</Link>
    <div className="plus-page-body">
      <img className="plus-page-art" src={plusArtwork.src} alt="" />
      <div className="plus-page-copy">
        <span className="plus-page-label"><img src={plusBadge.src} alt="" /> Cuevo Plus</span>
        <h1 id="plus-title">More music.<br /><span>More together.</span></h1>
        <ul>{benefits.map(([Icon, label]) => <li key={label}><Icon weight="fill" size={18} /> {label}</li>)}</ul>
        <div className="plus-page-price"><strong>99</strong> DH</div>
        {plan?.currentOffer && <p>Current plan: {plan.currentOffer.name}</p>}
        <p className="muted">Web checkout is unavailable.</p>
      </div>
    </div>
  </section>;
}
