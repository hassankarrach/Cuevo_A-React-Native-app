import React, {Suspense, useCallback, useEffect, useState} from 'react';
import {AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame, useRemotionEnvironment, useVideoConfig} from 'remotion';
import {Video} from '@remotion/media';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import {CanvasTexture, SRGBColorSpace} from 'three';
import {PhoneModel, StudioLighting} from './Phone';

const camera = {fov: 32, position: [0, 0, 10.2] as [number, number, number]};
const recording = staticFile('cuevo-get-started-smooth-sheet.mp4');
const focusEasing = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin)} as const;

function RecordedPhone() {
  const frame = useCurrentFrame();
  const {durationInFrames, fps} = useVideoConfig();
  const progress = interpolate(frame, [0, durationInFrames - 1], [0, 1], {easing: Easing.inOut(Easing.sin)});
  const time = frame / fps;
  const swipeFocus = interpolate(time, [5.72, 6.06, 6.56, 7.08], [0, 1, 1, 0], focusEasing);
  const {advance} = useThree();
  const {isRendering} = useRemotionEnvironment();
  const [{canvas, context, texture}] = useState(() => {
    const canvas = new OffscreenCanvas(1206, 2622);
    const context = canvas.getContext('2d')!;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return {canvas, context, texture};
  });
  useEffect(() => () => texture.dispose(), [texture]);
  const onVideoFrame = useCallback((image: CanvasImageSource) => {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    texture.needsUpdate = true;
    if (isRendering) advance(performance.now());
  }, [advance, canvas, context, isRendering, texture]);

  return <group
    position={[0, 2.55 * swipeFocus, 0]}
    rotation={[0, -.06 + .12 * progress, .018 - .036 * progress]}
    scale={1 + .045 * progress + .58 * swipeFocus}
  >
    <Video src={recording} muted headless onVideoFrame={onVideoFrame}/>
    <PhoneModel texture={texture}/>
  </group>;
}

export const GetStarted: React.FC = () => {
  const {width, height} = useVideoConfig();
  const {isStudio} = useRemotionEnvironment();

  return <AbsoluteFill
    style={{
      background: 'radial-gradient(ellipse at 15% 15%, #FF4D2428, transparent 55%), radial-gradient(ellipse at 90% 80%, #FF4D241A, transparent 50%), #FFF8F5',
    }}
    durationInFrames={448}
    trimBefore={63}
  >
    <ThreeCanvas width={width} height={height} camera={camera} dpr={isStudio ? .85 : 1}>
      <Suspense fallback={null}>
        <StudioLighting/>
        <RecordedPhone/>
      </Suspense>
    </ThreeCanvas>
  </AbsoluteFill>;
};
