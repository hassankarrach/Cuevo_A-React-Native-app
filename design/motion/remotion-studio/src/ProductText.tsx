import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame} from 'remotion';
import './product-text.css';

export const productTextDuration = 660;

const easing = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)} as const;
const musicSymbols = ['♫', '▲', '●', '▰', '♥', '✦', '▮', '♬'];

function OpeningCopy({frame}: {frame: number}) {
  const move = (start: number, end: number) => interpolate(frame, [start, end], [0, 1], easing);
  const prefixIn = move(2, 22);
  const anchorIn = move(12, 36);
  const suffixIn = move(34, 61);
  const prefixOut = move(108, 137);
  const suffixOut = move(136, 171);
  const resolve = move(285, 329);
  const exit = move(351, 368);
  const swap = move(214, 252);

  return <div className="product-text-copy" style={{opacity: 1 - exit}}>
    <div className="product-text-anchor" style={{transform: `translateX(${-143 * resolve}px)`}}>
      <span className="product-text-prefix" style={{
        opacity: prefixIn * (1 - prefixOut),
        transform: `translateY(${12 * (1 - prefixIn) - 28 * prefixOut}px)`,
      }}>In every room,</span>
      <span style={{opacity: anchorIn}}>everyone</span>
      <span className="product-text-suffix" style={{
        opacity: suffixIn * (1 - suffixOut),
        transform: `translateY(${10 * (1 - suffixIn) + 25 * suffixOut}px)`,
      }}>has a favorite song.</span>
      <span className="product-text-suffix product-text-resolve">
        {['gets', 'a', 'vote.'].map((word, index) => {
          const progress = move(279 + index * 12, 310 + index * 12);
          return <span key={word} style={{
            opacity: progress,
            transform: `translate(${18 * (1 - progress)}px, ${-11 * (1 - progress)}px)`,
            color: index === 2 ? '#d8452a' : undefined,
          }}>{word}</span>;
        })}
      </span>
    </div>
    {frame >= 20 && frame < 104 && <span className="product-text-bracket" style={{
      opacity: move(20, 39) * (1 - move(80, 104)),
      transform: `translateX(${168 * suffixIn}px) translateY(${14 * suffixIn}px)`,
    }}/>}
    {musicSymbols.map((symbol, index) => {
      const upper = index < 4;
      const slot = index % 4;
      const enter = move((upper ? 107 : 138) + slot * 6, (upper ? 137 : 169) + slot * 6);
      const leave = move(269 + slot * 7, 293 + slot * 7);
      const side = upper ? -1 : 1;
      const clusterX = side * (280 - 560 * swap);
      const slotOffset = (slot - 1.5) * (37 + 25 * Math.sin(Math.PI * swap));
      const x = clusterX + slotOffset + side * 30 * (1 - enter);
      const y = side * (83 * enter + 11 * Math.sin(Math.PI * swap)) - side * leave * 18;
      const flicker = Math.floor((frame + slot * 4) / 9);
      const glyph = frame < 182 || frame > 268 ? symbol : musicSymbols[(index + flicker) % musicSymbols.length];
      return <span key={index} className="product-text-symbol" aria-hidden style={{
        opacity: enter * (1 - leave),
        transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
        filter: `blur(${Math.sin(Math.PI * swap) * 2.6}px)`,
      }}>{glyph}</span>;
    })}
  </div>;
}

const tiles = [
  {x: -455, y: -210, w: 229, h: 169, roll: -13, cell: 0},
  {x: -225, y: -337, w: 196, h: 140, roll: 7, cell: 1},
  {x: 14, y: -366, w: 215, h: 154, roll: -8, cell: 2},
  {x: 266, y: -315, w: 238, h: 173, roll: 12, cell: 4},
  {x: 485, y: -159, w: 179, h: 138, roll: -9, cell: 3},
  {x: 528, y: 39, w: 194, h: 144, roll: 12, cell: 5},
  {x: 413, y: 240, w: 191, h: 143, roll: -9, cell: 0},
  {x: 171, y: 344, w: 215, h: 154, roll: 8, cell: 1},
  {x: -76, y: 363, w: 237, h: 164, roll: -7, cell: 4},
  {x: -321, y: 294, w: 213, h: 152, roll: 13, cell: 3},
  {x: -503, y: 122, w: 205, h: 159, roll: -10, cell: 2},
  {x: -545, y: -43, w: 174, h: 134, roll: 8, cell: 5},
];

function Collage({frame}: {frame: number}) {
  const leave = interpolate(frame, [487, 516], [0, 1], easing);
  const lineIn = interpolate(frame, [367, 396], [0, 1], easing);

  return <>
    {tiles.map((tile, index) => {
      const enter = interpolate(frame, [354 + index * 3, 410 + index * 3], [0, 1], easing);
      const phase = frame / 44 + index * .56;
      const spread = 1 + (1 - enter) * .58 + leave * .3;
      const x = tile.x * spread + Math.cos(phase) * 23;
      const y = tile.y * spread + Math.sin(phase) * 18;
      return <div key={index} className="product-text-tile" style={{
        width: tile.w,
        height: tile.h,
        backgroundImage: `url(${staticFile('product-text/cuevo-collage.png')})`,
        backgroundPosition: `${-(tile.cell % 3) * tile.w}px ${-Math.floor(tile.cell / 3) * tile.w + (tile.h - tile.w) / 2}px`,
        opacity: enter * (1 - leave),
        transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${tile.roll + Math.sin(phase) * 4}deg) scale(${.75 + .25 * enter})`,
      }}/>;
    })}
    <div className="product-text-line" style={{opacity: lineIn * (1 - leave)}}>
      Build the queue together.
    </div>
  </>;
}

function EndTitle({frame}: {frame: number}) {
  const assemble = interpolate(frame, [511, 558], [0, 1], easing);
  const fold = interpolate(frame, [561, 587], [0, 1], easing);
  const logo = interpolate(frame, [583, 618], [0, 1], easing);
  return <>
    {frame < 588 && <div className="product-text-large" style={{
      opacity: interpolate(frame, [509, 526], [0, 1], easing) * (1 - fold),
      transform: `scale(${1 - .65 * fold})`,
    }}>
      {'Together.'.split('').map((letter, index) => <span key={index} style={{
        transform: `translate(${(index - 4) * (1 - assemble) * 52}px, ${(index % 2 ? -1 : 1) * (1 - assemble) * 90}px)`,
      }}>{letter}</span>)}
    </div>}
    {frame >= 583 && <Img className="product-text-logo" src={staticFile('wordmark.png')} alt="Cuevo" style={{
      opacity: logo, transform: `translateY(${18 * (1 - logo)}px) scale(${.88 + .12 * logo})`,
    }}/>}
  </>;
}

export function ProductText() {
  const frame = useCurrentFrame();
  return <AbsoluteFill className="product-text-scene">
    <AbsoluteFill className="product-text-glow" style={{
      transform: `translateX(${Math.sin(frame / 137) * 38}px) scale(1.08)`,
    }}/>
    {frame < 368 && <OpeningCopy frame={frame}/>}
    {frame >= 354 && frame < 516 && <Collage frame={frame}/>}
    {frame >= 509 && <EndTitle frame={frame}/>}
  </AbsoluteFill>;
}
