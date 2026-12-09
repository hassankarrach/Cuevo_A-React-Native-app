import React, {Suspense} from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useRemotionEnvironment, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {Phone, StudioLighting} from './Phone';
import {CAMERA_DISTANCE, CAMERA_FOV, phoneMotion} from './phone-motion';
import {OpeningHeadline, OpeningIllustrations} from './OpeningIllustrations';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const camera = {fov: CAMERA_FOV, position: [0, 0, CAMERA_DISTANCE] as [number, number, number], near: .1, far: 100};
const renderer = {alpha: true, antialias: true, powerPreference: 'high-performance'} as const;

function PhoneShot() {
  const frame = useCurrentFrame();
  const {fps, width: canvasWidth, height} = useVideoConfig();
  const {isStudio} = useRemotionEnvironment();
  const pose = phoneMotion(frame / fps, canvasWidth / height);

  return <ThreeCanvas
    width={canvasWidth}
    height={height}
    camera={camera}
    gl={renderer}
    dpr={isStudio ? .7 : 1}
  >
    <Suspense fallback={null}>
      <StudioLighting/>
      <group position={pose.position} rotation={pose.rotation} scale={pose.scale}>
        <Phone/>
      </group>
    </Suspense>
  </ThreeCanvas>;
}

export const ReferenceOpening: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const time = frame / fps;
  const whiteout = interpolate(time, [2.30, 2.70], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const blur = interpolate(time, [2.25, 2.72], [0, 14], {...clamp, easing: Easing.in(Easing.quad)});

  return <AbsoluteFill style={{overflow: 'hidden', background: '#FFFFFF'}}>
    <AbsoluteFill style={{background: [
      'radial-gradient(ellipse at 1% 6%, #FF4D2438 0%, #FF4D2414 22%, transparent 55%)',
      'radial-gradient(ellipse at 64% -8%, #FFFFFF 0%, #FFFFFF99 19%, transparent 44%)',
      'radial-gradient(ellipse at 100% 52%, #FF4D241A 0%, #FF4D240A 27%, transparent 63%)',
      'linear-gradient(110deg, #FFF3EF, #FFFFFF 72%)',
    ].join(',')}}/>
    <AbsoluteFill style={{filter: blur > 0 ? `blur(${blur}px)` : undefined}}>
      <OpeningHeadline/>
      <OpeningIllustrations layer="back"/>
      <PhoneShot/>
      <OpeningIllustrations layer="front"/>
    </AbsoluteFill>
    <AbsoluteFill style={{background: 'linear-gradient(0deg, #FFDDD3 0%, #FFE8E0DB 4%, #FFF3EF66 12%, transparent 25%)', pointerEvents: 'none'}}/>
    <AbsoluteFill style={{background: '#fff', opacity: whiteout}}/>
  </AbsoluteFill>;
};
