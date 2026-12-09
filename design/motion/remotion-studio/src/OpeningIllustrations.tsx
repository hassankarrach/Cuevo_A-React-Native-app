import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const illustrations = [
  {name: 'headphones', x: 230, y: 315, startX: 800, startY: 490, size: 330, angle: -16, delay: .10, layer: 'back'},
  {name: 'vinyl', x: 1370, y: 350, startX: 800, startY: 530, size: 325, angle: 15, delay: .18, layer: 'back'},
  {name: 'music-note', x: 390, y: 715, startX: 510, startY: 800, size: 245, angle: -12, delay: .26, layer: 'front'},
  {name: 'heart', x: 1310, y: 755, startX: 1190, startY: 840, size: 225, angle: 14, delay: .34, layer: 'front'},
] as const;

export const OpeningHeadline: React.FC = () => {
  const time = useCurrentFrame() / useVideoConfig().fps;
  const entrance = interpolate(time, [0, .48], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});

  return <AbsoluteFill style={{pointerEvents: 'none'}}>
    <div style={{
      position: 'absolute', top: 120, left: 140, right: 140,
      textAlign: 'center', fontFamily: 'Lufga, sans-serif', fontWeight: 700,
      fontSize: 182, lineHeight: 1.12, letterSpacing: -9, whiteSpace: 'nowrap',
      color: '#FF4D24', opacity: entrance,
      transform: `translateY(${(1 - entrance) * 32}px) scale(${.96 + entrance * .04})`,
      textShadow: '0 5px 0 rgba(255, 77, 36, .08)',
    }}>Better together.</div>
  </AbsoluteFill>;
};

export const OpeningIllustrations: React.FC<{layer: 'back' | 'front'}> = ({layer}) => {
  const time = useCurrentFrame() / useVideoConfig().fps;

  return <AbsoluteFill style={{pointerEvents: 'none'}}>
    {illustrations.filter((item) => item.layer === layer).map((item) => {
      const entrance = interpolate(time, [item.delay, item.delay + .85], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
      const reveal = interpolate(time, [item.delay, item.delay + .18], [0, 1], clamp);
      const exitStart = 1.95 + item.delay * .35;
      const exitProgress = interpolate(time, [exitStart, exitStart + .58], [0, 1], clamp);
      const drop = exitProgress ** 3;
      const side = item.x < 960 ? -1 : 1;
      const floatIn = interpolate(entrance, [.75, 1], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)});
      const floatOut = interpolate(exitProgress, [0, .5], [1, 0], {...clamp, easing: Easing.inOut(Easing.sin)});
      const floatStrength = floatIn * floatOut;
      const floatPhase = 2 * Math.PI * (time / 1.8 + item.delay * 3);
      // Back-layer assets start inside the phone silhouette. The phone itself
      // occludes them as they fan out.
      const x = (item.startX - item.x) * (1 - entrance) + side * drop * 45
        + Math.cos(floatPhase) * 6 * floatStrength;
      const y = (item.startY - item.y) * (1 - entrance) + drop * 980
        + Math.sin(floatPhase) * 14 * floatStrength;
      const tilt = item.angle + side * ((1 - entrance) * 22 + drop * 12)
        + Math.cos(floatPhase) * 1.8 * floatStrength;
      // A vertical Gaussian streak grows with the accelerating drop's speed.
      const blurY = exitProgress ** 2 * 34;
      const filterId = `illustration-drop-${item.name}`;

      return <React.Fragment key={item.name}>
        <svg width={0} height={0} aria-hidden style={{position: 'absolute'}}>
          <defs>
            <filter id={filterId} x="-50%" y="-100%" width="200%" height="300%" colorInterpolationFilters="sRGB">
              <feGaussianBlur stdDeviation={`${blurY * .045} ${blurY}`}/>
            </filter>
          </defs>
        </svg>
        <div style={{
          position: 'absolute', left: item.x, top: item.y,
          width: item.size, height: item.size,
          transform: `translate(${x}px, ${y}px)`,
          opacity: reveal * interpolate(exitProgress, [.65, 1], [1, 0], clamp),
          filter: blurY > .1 ? `url(#${filterId})` : undefined,
        }}>
          <Img alt="" src={staticFile(`illustrations/cuevo-${item.name}.png`)} style={{
            width: '100%', height: '100%', objectFit: 'contain',
            transform: `rotate(${tilt}deg) scale(${.78 + entrance * .22})`,
          }}/>
        </div>
      </React.Fragment>;
    })}
  </AbsoluteFill>;
};
