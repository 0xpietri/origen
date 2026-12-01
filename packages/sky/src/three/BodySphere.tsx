import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, DoubleSide, ShaderMaterial, Vector3, type Group } from 'three';
import type { BodyId, Vec3 } from '../origen.ts';
import type { BodyStyle } from '../tuning.ts';
import { bodyMapUniforms } from './bodyMaps.ts';
import { cardSphereFragment, cardSphereVertex, LOOK_INDEX } from './shaders.ts';

/** True for visitors who ask for less motion: the card's sphere stands still. */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function Ball({
  id,
  style,
  light,
  ring,
}: {
  id: BodyId;
  style: BodyStyle;
  light: Vec3;
  ring: { open: number; angle: number } | null;
}) {
  const spin = useRef<Group>(null);
  const still = useMemo(() => prefersReducedMotion(), []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: cardSphereVertex,
        fragmentShader: cardSphereFragment,
        uniforms: {
          ...bodyMapUniforms(id),
          uLit: { value: new Color(style.colors[0]) },
          uShade: { value: new Color(style.colors[1]) },
          uAccent: { value: new Color(style.colors[2]) },
          uLook: { value: LOOK_INDEX[style.look] },
          uSeed: { value: 3 },
          uLight: { value: new Vector3(0, 0, 1) },
        },
        toneMapped: false,
      }),
    [id, style],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    (material.uniforms.uLight!.value as Vector3).set(...light).normalize();
  }, [material, light]);
  useFrame((_, dt) => {
    if (spin.current && !still) spin.current.rotation.y += Math.min(dt, 0.1) * 0.35;
  });
  const ringColor = useMemo(() => new Color(style.colors[2]), [style]);
  return (
    <group rotation={[0, 0, ring ? ring.angle : 0]}>
      <group ref={spin}>
        <mesh material={material}>
          <sphereGeometry args={[1, 48, 32]} />
        </mesh>
      </group>
      {ring && (
        // The rings as seen from Unquillo: opened by origen's apparent tilt.
        <mesh rotation={[Math.PI / 2 - Math.asin(Math.max(-1, Math.min(1, ring.open))), 0, 0]}>
          <ringGeometry args={[1.32, 2.1, 72]} />
          <meshBasicMaterial
            color={ringColor}
            side={DoubleSide}
            transparent
            opacity={0.85}
            toneMapped={false}
          />
        </mesh>
      )}
    </group>
  );
}

/**
 * The body as a small 3D sphere that turns, wearing the same painted map as in the sky and lit
 * from where the Sun really is for it, so the Moon's card shows its real phase. A second, tiny WebGL canvas
 * that exists only while the card is open.
 */
export function BodySphere({
  id,
  style,
  light,
  ring,
}: {
  id: BodyId;
  style: BodyStyle;
  light: Vec3;
  ring: { open: number; angle: number } | null;
}) {
  return (
    <div className="body-sphere" aria-hidden="true">
      <Canvas
        orthographic
        camera={{ position: [0, 0, 10], zoom: ring ? 42 : 72 }}
        gl={{ antialias: true, alpha: true }}
        dpr={[1, 2]}
      >
        <Ball id={id} style={style} light={light} ring={ring} />
      </Canvas>
    </div>
  );
}
