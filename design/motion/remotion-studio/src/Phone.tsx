import React, {useMemo} from 'react';
import {staticFile} from 'remotion';
import {useLoader} from '@react-three/fiber';
import {Environment, Lightformer} from '@react-three/drei';
import * as THREE from 'three';

function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape(), x = -w/2, y = -h/2;
  s.moveTo(x+r,y); s.lineTo(x+w-r,y); s.quadraticCurveTo(x+w,y,x+w,y+r);
  s.lineTo(x+w,y+h-r); s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  s.lineTo(x+r,y+h); s.quadraticCurveTo(x,y+h,x,y+h-r);
  s.lineTo(x,y+r); s.quadraticCurveTo(x,y,x+r,y);
  return s;
}

function bodyGeometry(w: number, h: number, r: number, depth: number) {
  const geometry = new THREE.ExtrudeGeometry(roundedRect(w,h,r), {
    depth, bevelEnabled: true, bevelSize: .014, bevelThickness: .014,
    bevelSegments: 5, curveSegments: 24,
  });
  geometry.translate(0,0,-depth/2);
  return geometry;
}

// Model only. The shot owns all movement so the body and display stay together.
export const Phone = React.memo(function Phone() {
  const texture = useLoader(THREE.TextureLoader, staticFile('screen.png'));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return <PhoneModel texture={texture}/>;
});

export const PhoneModel = React.memo(function PhoneModel({texture}: {texture: THREE.Texture | null}) {
  const shell = useMemo(() => bodyGeometry(2.38, 5.12, .34, .18), []);
  const bezel = useMemo(() => bodyGeometry(2.33, 5.07, .32, .025), []);
  const display = useMemo(() => {
    const w = 2.27, h = w * 2622 / 1206;
    const geometry = new THREE.ShapeGeometry(roundedRect(w, h, .285), 32);
    const position = geometry.attributes.position, uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (position.getX(i) + w/2)/w, (position.getY(i) + h/2)/h);
    }
    return geometry;
  }, []);

  return <group>
    <mesh geometry={shell}><meshPhysicalMaterial color="#56505a" metalness={.92} roughness={.24} clearcoat={1}/></mesh>
    <mesh geometry={bezel} position={[0,0,.115]}><meshPhysicalMaterial color="#09090d" roughness={.21} clearcoat={1}/></mesh>
    <mesh geometry={display} position={[0,0,.151]}><meshBasicMaterial map={texture} color={texture ? '#fff' : '#09090d'} toneMapped={false}/></mesh>
    <mesh geometry={bezel} position={[0,0,-.115]}><meshPhysicalMaterial color="#29272c" metalness={.7} roughness={.28}/></mesh>
    {[[-1.205, 1.45, .22], [-1.205, .91, .44], [-1.205, .32, .44], [1.205, .77, .72]].map(([x,y,h], i) =>
      <mesh key={i} position={[x,y,0]}>
        <boxGeometry args={[.03,h,.07]}/>
        <meshStandardMaterial color="#625c65" metalness={1} roughness={.24}/>
      </mesh>,
    )}
  </group>;
});

export const StudioLighting = React.memo(function StudioLighting() {return <>
  <ambientLight intensity={.8}/>
  <directionalLight position={[3,6,8]} intensity={2}/>
  <Environment resolution={128} frames={1}>
    <Lightformer intensity={3} position={[-4,3,4]} rotation={[0,.6,0]} scale={[3,8,1]}/>
    <Lightformer intensity={2} color="#FFFFFF" position={[4,1,3]} rotation={[0,-.7,0]} scale={[2,7,1]}/>
    <Lightformer intensity={2} color="#FFDDD3" position={[-2,-3,-4]} scale={[5,4,1]}/>
  </Environment>
</>;});
