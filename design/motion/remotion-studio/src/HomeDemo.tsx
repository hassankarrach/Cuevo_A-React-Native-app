import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

const home = staticFile('home-demo/cuevo-home-capture.png');
const room = staticFile('home-demo/cuevo-room-capture.png');
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const smooth = Easing.inOut(Easing.cubic);
const out = Easing.out(Easing.cubic);

function crop(src: string, x: number, y: number, width: number, height: number) {
  return <div style={{width, height, overflow: 'hidden', position: 'relative'}}>
    <Img src={src} style={{position: 'absolute', left: -x, top: -y, width: 390, height: 848, maxWidth: 'none'}}/>
  </div>;
}

function PhoneScreen({src, opacity}: {src: string; opacity: number}) {
  return <div style={{position: 'absolute', inset: 13, borderRadius: 43, overflow: 'hidden', opacity, background: '#FFF9F5'}}>
    <Img src={src} style={{width: '100%', height: '100%', objectFit: 'fill'}}/>
  </div>;
}

export const HomeDemo: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const entrance = interpolate(t, [0, .75], [0, 1], {...clamp, easing: out});
  const split = interpolate(t, [.68, 1.95], [0, 1], {...clamp, easing: smooth});
  const dive = interpolate(t, [2.05, 3.35], [0, 1], {...clamp, easing: smooth});
  const settle = interpolate(t, [3.25, 4.65], [0, 1], {...clamp, easing: smooth});
  const roomOpacity = interpolate(t, [3.12, 3.5], [0, 1], clamp);
  const cardExit = interpolate(t, [3.2, 4.0], [0, 1], clamp);
  const flash = interpolate(t, [3.05, 3.22, 3.42], [0, .66, 0], clamp);
  const wobble = Math.sin(t * 4.1) * 9;
  const phoneX = 755 - split * 150 + dive * 640 - settle * 310;
  const phoneY = 68 + (1-entrance)*630 - dive*20 + settle*40;
  const phoneScale = .98 - split*.2 - dive*.17 + settle*.32;
  const phoneRY = -24 + split*29 - dive*76 + settle*68;
  const vinylX = 1260 - dive*410 + settle*650;
  const vinylY = 360 - dive*80 + settle*65;
  const vinylScale = .3 + dive*1.35 - settle*.55;
  const backdrop = `radial-gradient(circle at ${60-dive*25}% ${40+dive*10}%, #FFF5EF 0%, #FFE7DB 38%, #F7AD8B 100%)`;

  return <AbsoluteFill style={{overflow: 'hidden', perspective: 1500, background: backdrop, fontFamily: 'Arial, sans-serif'}}>
    <AbsoluteFill style={{opacity: split*.8, background: 'radial-gradient(circle at 49% 48%, #FFFFFF99, transparent 34%)'}}/>
    {[0, 1, 2].map((i) => <div key={i} style={{position: 'absolute', left: 975, top: 530, width: 720+i*420, height: 720+i*420, border: '2px solid #FF724866', borderRadius: '50%', opacity: split*(1-dive*.5), transform: `translate(-50%, -50%) rotate(${(i%2 ? -1 : 1)*t*12}deg) scale(${.55+split*.45})`}}/>)}

    {/* The exact simulator capture stays on the phone. The same captured pixels lift out as layers. */}
    <div style={{position: 'absolute', left: phoneX, top: phoneY, width: 420, height: 906, borderRadius: 62, background: '#222025', boxShadow: '25px 48px 90px #672D3255, inset 0 0 0 4px #655E62', opacity: entrance, transform: `perspective(1600px) rotateY(${phoneRY}deg) rotateZ(${(1-entrance)*-15 + split*3}deg) scale(${phoneScale})`, zIndex: 3}}>
      <PhoneScreen src={home} opacity={1-roomOpacity}/>
      <PhoneScreen src={room} opacity={roomOpacity}/>
      <div style={{position: 'absolute', top: 13, left: 152, width: 116, height: 33, borderRadius: '0 0 22px 22px', background: '#050505', opacity: .96}}/>
    </div>

    <div style={{position: 'absolute', left: 615-split*515-dive*180, top: 198-split*55-dive*150+wobble*split, opacity: split*(1-dive), transform: `perspective(1300px) rotateY(${-24*split}deg) rotateZ(${-7*split}deg) scale(${.58+split*.76})`, transformOrigin: 'top left', borderRadius: 30, overflow: 'hidden', boxShadow: '35px 65px 95px #8B493B66', zIndex: 5}}>
      {crop(home, 19, 68, 351, 291)}
    </div>

    <div style={{position: 'absolute', left: 830+split*520-dive*480, top: 422-split*150-dive*120-wobble*split, opacity: split*(1-cardExit), transform: `perspective(1300px) rotateY(${21*split-28*dive}deg) rotateZ(${8*split-17*dive}deg) scale(${.65+split*.8+dive*.95})`, transformOrigin: 'top left', borderRadius: 24, overflow: 'hidden', boxShadow: '-28px 53px 85px #7B332F77', zIndex: 7}}>
      {crop(home, 20, 435, 160, 212)}
    </div>

    <div style={{position: 'absolute', left: 765+split*260-dive*300, top: 578+split*300+dive*100+wobble*split, opacity: split*(1-dive)*(1-cardExit), transform: `perspective(1300px) rotateX(${16*split}deg) rotateZ(${-9*split}deg) scale(${.68+split*.7})`, transformOrigin: 'top left', borderRadius: 25, overflow: 'hidden', boxShadow: '15px 45px 75px #743B4266', zIndex: 6}}>
      {crop(home, 20, 733, 350, 110)}
    </div>

    {/* A record cut from the real room screen is the visual bridge into that screen. */}
    <div style={{position: 'absolute', left: vinylX, top: vinylY, width: 310, height: 310, overflow: 'hidden', borderRadius: '50%', opacity: dive, boxShadow: '0 30px 70px #3E171780', transform: `perspective(900px) rotateY(${72-72*dive}deg) rotateZ(${t*125}deg) scale(${vinylScale})`, zIndex: 9}}>
      <Img src={room} style={{position: 'absolute', width: 866, height: 1880, maxWidth: 'none', left: -465, top: -400}}/>
    </div>

    <div style={{position: 'absolute', left: 132, top: 725, opacity: settle, transform: `translateY(${(1-settle)*80}px)`, color: '#281D1C', zIndex: 10}}>
      <div style={{fontSize: 24, fontWeight: 900, letterSpacing: 5, color: '#F54F2D'}}>CUEVO ROOMS</div>
      <div style={{fontSize: 70, fontWeight: 900, lineHeight: 1.04, marginTop: 15}}>One tap into<br/>the music.</div>
    </div>
    <AbsoluteFill style={{background: '#fff', opacity: flash, pointerEvents: 'none', zIndex: 12}}/>
  </AbsoluteFill>;
};
