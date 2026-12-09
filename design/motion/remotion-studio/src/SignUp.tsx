import React from 'react';
import {AbsoluteFill, Easing, Img, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import './signup.css';

const ease = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin)} as const;
const email = 'cuevo-motion-1202@example.com';
const password = '••••••••••';

type Entry = {value: string; start: number; length: number; x: number; y: number; width: number; code?: boolean};
type Press = {at: number; y: number};

const xPercent = (x: number) => (x / 402) * 100 + '%';
const yPercent = (y: number) => (y / 874) * 100 + '%';

function TypedEntry({value, start, length, x, y, width, code}: Entry) {
  const frame = useCurrentFrame();
  const count = Math.floor(interpolate(frame, [start - 1, start + length], [0, value.length], ease));
  if (frame < start) return null;
  return <div className="sign-up-capture-value" data-code={code} style={{left: xPercent(x), top: yPercent(y), width: xPercent(width)}}>
    <span>{value.slice(0, count)}{frame < start + length && <i className="sign-up-caret"/>}</span>
  </div>;
}

function CapturedScreen({screen, entries = [], press}: {screen: string; entries?: Entry[]; press?: Press}) {
  const frame = useCurrentFrame();
  const tap = press ? interpolate(frame, [press.at - 5, press.at, press.at + 6], [0, 1, 0], ease) : 0;
  return <AbsoluteFill className="sign-up-capture">
    <Img src={staticFile('signup/cuevo-' + screen + '-screen.png')}/>
    {entries.map((entry) => <TypedEntry key={entry.start} {...entry}/>)}
    {press && <div className="sign-up-capture-tap" style={{top: yPercent(press.y), opacity: tap * .2}}/>}
    {press && <ClickCursor press={press}/>}
  </AbsoluteFill>;
}

function ClickCursor({press}: {press: Press}) {
  const time = useCurrentFrame() - press.at;
  const approach = interpolate(time, [-18, 0], [0, 1], {...ease, easing: Easing.out(Easing.cubic)});
  const opacity = interpolate(time, [-18, -13, 4, 9], [0, 1, 1, 0], ease);
  const pulse = interpolate(time, [0, 10], [0, 1], ease);
  const scale = interpolate(time, [-4, 0, 5], [1, .78, 1], ease);
  if (opacity === 0) return null;

  return <div className="sign-up-click-cursor" aria-hidden style={{
    left: xPercent(201 + 80 * (1 - approach)),
    top: yPercent(press.y + 28 + 38 * (1 - approach) ** 2),
    opacity,
  }}>
    {time >= 0 && <div className="sign-up-click-ring" style={{
      opacity: 1 - pulse,
      transform: `translate(-50%, -50%) scale(${.35 + pulse * 1.65})`,
    }}/>}
    <div className="sign-up-cursor-arrow" style={{transform: `rotate(-9deg) scale(${scale})`}}/>
  </div>;
}

export const signUpDuration = 573;

// Each screen change cuts to a new angle. Targets use the 402 × 874 screenshot grid.
const shots = [
  {range: [0, 135], start: [197, 300, -125, -55, 1.78, -8, -26, -12], end: [209, 311, 48, 5, 2.58, -3, -14, -6]},
  {range: [136, 248], start: [182, 613, 132, 23, 2.38, 11, 28, 9], end: [189, 616, 37, -19, 2.56, 5, 19, 5]},
  {range: [249, 314], start: [201, 389, -110, -28, 1.28, -5, -13, -5], end: [201, 420, -53, -20, 1.32, -2, -9, -3]},
  {range: [315, 391], start: [201, 367, -48, -18, 1.32, -2, -9, -3], end: [201, 355, 32, -20, 1.61, -7, -19, -6]},
  {range: [392, 502], start: [190, 637, -140, 34, 2.15, 13, -25, -11], end: [200, 654, -31, -28, 2.42, 7, -11, -5]},
  {range: [503, 572], start: [201, 457, 120, 9, 1.07, 2, 20, 6], end: [201, 437, 29, 0, .99, 0, 7, 2]},
];

function phonePoseAt(frame: number) {
  const shot = shots.find(({range}) => frame <= range[1]) ?? shots[shots.length - 1];
  return shot.start.map((value, axis) => interpolate(frame, shot.range, [value, shot.end[axis]], {
    ...ease,
    easing: Easing.bezier(.22, .39, .65, .87),
  }));
}

function SignUpAccents() {
  const frame = useCurrentFrame();
  if (frame < 503) return null;

  const localFrame = frame - 503;
  const reveal = interpolate(localFrame, [3, 25], [0, 1], {...ease, easing: Easing.out(Easing.cubic)});
  const phase = localFrame / 60 * Math.PI;

  return <AbsoluteFill className="sign-up-accents" style={{opacity: reveal}} aria-hidden>
    <div className="sign-up-headline" style={{
      left: 135,
      top: 323,
      transform: `translateY(${(1 - reveal) * 45}px) rotate(-7deg)`,
    }}>
      You’re<br/>in.
    </div>
    <Img className="sign-up-prop" src={staticFile('illustrations/cuevo-headphones.png')} style={{
      left: 1330,
      top: 154,
      width: 340,
      transform: `translateY(${(1 - reveal) * 50 + Math.sin(phase) * 17}px) rotate(${-11 + Math.cos(phase) * 5}deg)`,
    }}/>
    <Img className="sign-up-prop" src={staticFile('illustrations/cuevo-music-note.png')} style={{
      left: 508,
      top: 716,
      width: 215,
      transform: `translateY(${(1 - reveal) * 68 - Math.sin(phase + .4) * 20}px) rotate(${15 + Math.sin(phase) * 6}deg)`,
    }}/>
  </AbsoluteFill>;
}

export function SignUp() {
  const [targetX, targetY, x, y, scale, pitch, yaw, roll] = phonePoseAt(useCurrentFrame());

  const pivotX = (targetX / 402 - .5) * (950 * 402 / 874);
  const pivotY = (targetY / 874 - .5) * 950;

  return <AbsoluteFill className="sign-up-scene">
    <SignUpAccents/>
    <div className="sign-up-rig" style={{
      transform: `perspective(1450px) translate(${x}px, ${y}px) rotateX(${pitch}deg) rotateY(${yaw}deg) rotateZ(${roll}deg) scale(${scale}) translate(${-pivotX}px, ${-pivotY}px)`,
    }}>
      <div className="sign-up-rail"/>
      <div className="sign-up-phone sign-up-screen">
        <Sequence durationInFrames={136} layout="none">
          <CapturedScreen screen="signup" entries={[
            {value: email, start: 16, length: 50, x: 80, y: 243, width: 270},
            {value: password, start: 70, length: 37, x: 80, y: 326, width: 225},
          ]} press={{at: 128, y: 377}}/>
        </Sequence>
        <Sequence from={136} durationInFrames={113} layout="none">
          <CapturedScreen screen="verify" entries={[
            {value: '482731', start: 24, length: 46, x: 79, y: 582, width: 165, code: true},
          ]} press={{at: 104, y: 636}}/>
        </Sequence>
        <Sequence from={249} durationInFrames={66} layout="none">
          <CapturedScreen screen="verified" press={{at: 57, y: 526}}/>
        </Sequence>
        <Sequence from={315} durationInFrames={77} layout="none">
          <CapturedScreen screen="login" entries={[
            {value: password, start: 16, length: 35, x: 80, y: 326, width: 225},
          ]} press={{at: 68, y: 421}}/>
        </Sequence>
        <Sequence from={392} durationInFrames={111} layout="none">
          <CapturedScreen screen="profile" entries={[
            {value: 'Alex', start: 12, length: 23, x: 44, y: 562, width: 194},
            {value: 'alexbeats1202', start: 37, length: 32, x: 44, y: 671, width: 194},
          ]} press={{at: 101, y: 720}}/>
        </Sequence>
        <Sequence from={503} durationInFrames={70} layout="none">
          <CapturedScreen screen="notifications"/>
        </Sequence>
      </div>
    </div>
  </AbsoluteFill>;
}
