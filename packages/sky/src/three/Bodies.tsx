import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  Color,
  DoubleSide,
  Mesh,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Group,
} from 'three';
import { orbitDistance, spreadBodies } from '../look.ts';
import { BODY_IDS, type BodyId, type Vec3 } from '../origen.ts';
import { bodyPlaces, bodySpots } from '../pick.ts';
import { enuToWorld, type BodyNow, type SkyNow } from '../sky.ts';
import { skyLook as defaultLook, type BodyStyle, type SkyLook } from '../tuning.ts';
import { bodyMapUniforms } from './bodyMaps.ts';
import {
  haloFragment,
  haloVertex,
  LOOK_INDEX,
  orbFragment,
  orbVertex,
  ringFragment,
  ringVertex,
} from './shaders.ts';

const noRaycast = () => null;
const UP = new Vector3(0, 1, 0);
/** A pointer that moved more than this many pixels was a drag, not a tap. */
const CLICK_SLOP = 6;

function orbMaterial(id: BodyId, style: BodyStyle, seed: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: orbVertex,
    fragmentShader: orbFragment,
    uniforms: {
      ...bodyMapUniforms(id),
      uLit: { value: new Color(style.colors[0]) },
      uShade: { value: new Color(style.colors[1]) },
      uAccent: { value: new Color(style.colors[2]) },
      uLook: { value: LOOK_INDEX[style.look] },
      uSeed: { value: seed },
      uLight: { value: new Vector3(0, 1, 0) },
      uAlpha: { value: 1 },
      uDim: { value: 0 },
      uHaze: { value: new Color() },
      uHazeK: { value: 0 },
    },
    transparent: true,
    toneMapped: false,
  });
}

/** One body this frame, handed to the site's `shade` to decide how it shows. */
export interface BodyFrame {
  id: BodyId;
  body: BodyNow;
  /** The body minus the centre it hangs round, world metres. */
  rel: Vec3;
  /** How far it hangs, metres, and the farthest any body may (for haze). */
  far: number;
  /** Its radius, metres, and its outer radius counting Saturn's rings. */
  r: number;
  outer: number;
  /** The camera's unit view direction. */
  forward: Vec3;
}

/** How one body shows this frame. Every body defaults to whole and sharp. */
export interface BodyShade {
  /** 0 hidden, 1 whole. */
  alpha: number;
  /** How much darker, 0 to 1. */
  dim: number;
  /** How much it fades into `haze`, 0 to 1. */
  hazeK: number;
  /** The Sun's halo opacity (only read for the Sun). */
  halo: number;
  /** Whether a tap reaches it. */
  clickable: boolean;
}

const SHARP: BodyShade = { alpha: 1, dim: 0, hazeK: 0, halo: 1, clickable: true };

export interface BodiesProps {
  /** The sky right now (interpolated by the site), or null: then nothing shows. */
  now: () => SkyNow | null;
  /** The point the bodies hang round, world metres (read every frame). */
  centre: Vector3;
  /** The visitor's size share (`bodyScaleOf`). */
  scale: number;
  /** A number to vary each body's painted noise by (the site's seed). */
  seed: number;
  /** Seconds of animation (the spheres turn slowly). */
  time: () => number;
  /** A tap on a body. */
  onSelect: (id: BodyId) => void;
  /** How each body shows this frame; whole and sharp when absent. */
  shade?: (f: BodyFrame) => BodyShade;
  /** The colour far bodies fade into (linear), when `shade` asks for haze. */
  haze?: Color;
  look?: SkyLook;
}

/** Sets the canvas cursor while over something clickable. */
function hoverCursor(e: ThreeEvent<PointerEvent>, on: boolean) {
  const el = e.nativeEvent.target as HTMLElement | null;
  if (el?.style) el.style.cursor = on ? 'pointer' : '';
}

/**
 * The Sun, the Moon and the planets as big painted spheres round a centre (marcos, 2026-11-16:
 * "que se vean todos los planetas grandes y cerca"): the floating island, or the ship. Each
 * hangs at its real direction (origen's azimuth and altitude), nearer or farther by its real
 * distance (the Moon nearest, Pluto farthest), sized by the square root of its real size so
 * Jupiter dwarfs Pluto, nudged apart where they would touch. Each sphere wears its painted map,
 * turns slowly, and is lit from where the Sun really is for it, so the Moon shows its phase.
 * The site's `shade` decides how each one shows (faded over the island, darker under a grey
 * sky); a tap calls `onSelect`. Where each one lands goes to `bodySpots` and `bodyPlaces`.
 */
export function Bodies({
  now: nowOf,
  centre,
  scale,
  seed,
  time,
  onSelect,
  shade,
  haze,
  look = defaultLook,
}: BodiesProps) {
  const orbit = look.orbit;
  const styles = useMemo(() => new Map(look.bodies.map((b) => [b.id, b] as const)), [look]);
  const radii = useMemo(
    () => BODY_IDS.map((id) => styles.get(id)!.radius_m * scale),
    [styles, scale],
  );

  const sphere = useMemo(() => new SphereGeometry(1, 48, 32), []);
  const card = useMemo(() => new PlaneGeometry(1, 1), []);
  const ringGeo = useMemo(
    () => new RingGeometry(orbit.ring_m[0], orbit.ring_m[1], 128, 1),
    [orbit.ring_m],
  );
  const materials = useMemo(
    () =>
      new Map(
        BODY_IDS.map((id, i) => [id, orbMaterial(id, styles.get(id)!, (seed % 97) + i)] as const),
      ),
    [styles, seed],
  );
  const halo = useMemo(() => {
    const sun = styles.get('sun')!;
    return new ShaderMaterial({
      vertexShader: haloVertex,
      fragmentShader: haloFragment,
      uniforms: {
        uColor: { value: new Color(sun.colors[0]) },
        uAlpha: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
  }, [styles]);
  const ring = useMemo(() => {
    const saturn = styles.get('saturn')!;
    return new ShaderMaterial({
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      uniforms: {
        uLit: { value: new Color(saturn.colors[0]) },
        uAccent: { value: new Color(saturn.colors[2]) },
        uAlpha: { value: 1 },
        uDim: { value: 0 },
        uInner: { value: orbit.ring_m[0] },
        uOuter: { value: orbit.ring_m[1] },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
  }, [styles, orbit.ring_m]);
  useEffect(
    () => () => {
      for (const m of materials.values()) m.dispose();
      halo.dispose();
      ring.dispose();
      sphere.dispose();
      card.dispose();
      ringGeo.dispose();
    },
    [materials, halo, ring, sphere, card, ringGeo],
  );

  const groups = useRef(new Map<BodyId, Group>());
  const balls = useRef(new Map<BodyId, Mesh>());
  const haloRef = useRef<Mesh>(null);
  const ringRef = useRef<Mesh>(null);
  const spread = useRef<{ from: unknown; radii: unknown; far: number[]; dirs: Vec3[] }>({
    from: null,
    radii: null,
    far: [],
    dirs: [],
  });
  const tmp = useMemo(
    () => ({
      fwd: new Vector3(),
      pole: new Vector3(),
      p: new Vector3(),
      edge: new Vector3(),
    }),
    [],
  );

  useFrame((state) => {
    const now = nowOf();
    bodySpots.length = 0;
    if (!now) {
      for (const g of groups.current.values()) g.visible = false;
      if (haloRef.current) haloRef.current.visible = false;
      return;
    }
    // Nudge apart the bodies that would overlap, each time the sky is interpolated afresh.
    if (spread.current.from !== now || spread.current.radii !== radii) {
      const far = BODY_IDS.map((id) => orbitDistance(now.bodies[id].distance_km, orbit.distance));
      spread.current = {
        from: now,
        radii,
        far,
        dirs: spreadBodies(
          BODY_IDS.map((id) => enuToWorld(now.bodies[id].dir)),
          radii,
          far,
          orbit.gap,
        ),
      };
    }
    const cam = state.camera;
    cam.getWorldDirection(tmp.fwd);
    const forward: Vec3 = [tmp.fwd.x, tmp.fwd.y, tmp.fwd.z];
    const rect = state.gl.domElement.getBoundingClientRect();
    const t = time();

    BODY_IDS.forEach((id, i) => {
      const group = groups.current.get(id);
      const ball = balls.current.get(id);
      if (!group || !ball) return;
      const b = now.bodies[id];
      const r = radii[i]!;
      const d = spread.current.dirs[i]!;
      const far = spread.current.far[i]!;
      const rel: Vec3 = [d[0] * far, d[1] * far, d[2] * far];
      group.position.set(centre.x + rel[0], centre.y + rel[1], centre.z + rel[2]);
      group.scale.setScalar(r);
      bodyPlaces.set(id, { at: [group.position.x, group.position.y, group.position.z], r });
      // Saturn's axis points along its ring pole; the rest turn about the world's up.
      if (b.ring_pole) {
        const w = enuToWorld(b.ring_pole);
        tmp.pole.set(w[0], w[1], w[2]).normalize();
        group.quaternion.setFromUnitVectors(UP, tmp.pole);
      } else group.quaternion.identity();
      ball.rotation.y = t * orbit.spin_rad_s * (id === 'sun' ? 0.4 : 0.8 + 0.06 * i);

      const outer = b.ring_pole ? r * orbit.ring_m[1] : r;
      const s = shade ? shade({ id, body: b, rel, far, r, outer, forward }) : SHARP;
      group.visible = s.alpha > 0.01;
      const m = materials.get(id)!;
      const u = m.uniforms;
      u.uAlpha!.value = s.alpha;
      u.uDim!.value = s.dim;
      if (haze) (u.uHaze!.value as Color).copy(haze);
      u.uHazeK!.value = s.hazeK;
      if (b.light_dir) {
        const l = enuToWorld(b.light_dir);
        (u.uLight!.value as Vector3).set(l[0], l[1], l[2]);
      }
      // A sphere that is all there hides what is behind it; a faded one lets it through.
      m.depthWrite = s.alpha > 0.97;
      if (id === 'saturn' && ringRef.current) {
        const ru = (ringRef.current.material as ShaderMaterial).uniforms;
        ru.uAlpha!.value = s.alpha;
        ru.uDim!.value = s.dim;
      }
      if (id === 'sun' && haloRef.current) {
        const h = haloRef.current;
        h.visible = group.visible;
        h.position.copy(group.position);
        h.quaternion.copy(cam.quaternion);
        h.scale.setScalar(r * 3.2);
        (h.material as ShaderMaterial).uniforms.uAlpha!.value = s.halo;
      }

      // Taps: only a body that is clearly there catches them.
      ball.raycast = s.clickable ? Mesh.prototype.raycast : noRaycast;
      if (s.clickable) {
        tmp.p.copy(group.position).project(cam);
        if (Math.abs(tmp.p.x) < 1.2 && Math.abs(tmp.p.y) < 1.2 && tmp.p.z < 1) {
          const x = ((tmp.p.x + 1) / 2) * rect.width;
          const y = ((1 - tmp.p.y) / 2) * rect.height;
          // Its radius on screen: a point on its rim, across the view (any camera).
          tmp.edge.setFromMatrixColumn(cam.matrixWorld, 1).multiplyScalar(r).add(group.position);
          tmp.edge.project(cam);
          const ry = ((1 - tmp.edge.y) / 2) * rect.height;
          const rx = ((tmp.edge.x + 1) / 2) * rect.width;
          bodySpots.push({ id, x, y, r: Math.hypot(rx - x, ry - y) });
        }
      }
    });
  });

  return (
    <group name="bodies">
      <mesh
        ref={haloRef}
        name="body-sun-halo"
        geometry={card}
        material={halo}
        renderOrder={1}
        visible={false}
        raycast={noRaycast}
      />
      {BODY_IDS.map((id) => (
        <group
          key={id}
          name={`body-${id}`}
          visible={false}
          ref={(el) => {
            if (el) groups.current.set(id, el);
            else groups.current.delete(id);
          }}
        >
          <mesh
            name={`body-${id}-sphere`}
            geometry={sphere}
            material={materials.get(id)!}
            renderOrder={2}
            ref={(el) => {
              if (el) balls.current.set(id, el);
              else balls.current.delete(id);
            }}
            onClick={(e) => {
              if (e.delta > CLICK_SLOP) return;
              // Only the nearest thing under the pointer: never a body behind something.
              if (e.intersections[0]?.object !== e.object) return;
              e.stopPropagation();
              onSelect(id);
            }}
            onPointerOver={(e) => hoverCursor(e, true)}
            onPointerOut={(e) => hoverCursor(e, false)}
          />
          {id === 'saturn' && (
            <mesh
              ref={ringRef}
              name="body-saturn-ring"
              geometry={ringGeo}
              material={ring}
              rotation={[-Math.PI / 2, 0, 0]}
              renderOrder={3}
              raycast={noRaycast}
            />
          )}
        </group>
      ))}
    </group>
  );
}
