import wordmark from '../../mobile/assets/brand/cuevo-flow-wordmark.png';
import welcomeArt from '../../mobile/assets/illustrations/cuevo-welcome-art.png';

export default function AuthLayout({ children }) {
  return <main className="login">
    <section className="login-art">
      <img className="wordmark" src={wordmark.src} alt="Cuevo" />
      <div className="login-illustration"><img src={welcomeArt.src} alt="" /></div>
      <p>Your music.<br />Better together.</p>
    </section>
    <section className="login-panel"><div className="login-card">{children}</div></section>
  </main>;
}
