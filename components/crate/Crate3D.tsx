"use client";
/**
 * WebGL crate renderer (React Three Fiber). Thin box sleeves with mapped
 * artwork, PBR materials, key/fill lighting, soft shadows and contact
 * shadows. Renders on demand only while the browse position moves.
 * Nearby sleeves (±10) get full textures; distant ones use plain materials.
 */
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { ReleaseView } from "@/types/view";
import { cyclicOffset, sleevePose } from "./physics";
import type { CrateRendererProps } from "./types";

const S = 0.315; // sleeve size (m)
const T = 0.0035; // sleeve thickness
const DZ = 0.0078; // packing pitch
const DETAIL = 10;

/* ---------------- Texture manager ---------------- */
const loader = typeof window !== "undefined" ? new THREE.TextureLoader() : null;

function useTextureCache() {
  const cache = useRef(new Map<string, THREE.Texture>());
  useEffect(() => {
    const c = cache.current;
    return () => {
      for (const t of c.values()) t.dispose();
      c.clear();
    };
  }, []);
  return cache.current;
}

function genericTexture(r: ReleaseView): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, "#b8956a");
  grad.addColorStop(1, "#a5835a");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = "#1a1714";
  g.beginPath();
  g.arc(256, 256, 96, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#cd764b";
  g.beginPath();
  g.arc(256, 256, 84, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#2b2118";
  g.font = "bold 30px IBM Plex Sans, sans-serif";
  g.fillText((r.label?.name ?? "Independent").toUpperCase().slice(0, 22), 34, 62);
  g.font = "20px IBM Plex Mono, monospace";
  g.textAlign = "right";
  g.fillText(r.artists.join(" & ").slice(0, 28), 478, 450);
  g.fillText(r.title.slice(0, 28), 478, 478);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function backTexture(r: ReleaseView): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e3dfd3";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#444";
  g.font = "bold 15px IBM Plex Sans, sans-serif";
  g.fillText((r.label?.name ?? "").slice(0, 24), 18, 30);
  g.font = "12px IBM Plex Mono, monospace";
  g.fillText(r.catalogueNumber ?? "", 18, 48);
  r.tracks.slice(0, 8).forEach((t, i) => g.fillText(`${t.position} ${t.title}`.slice(0, 26), 18, 80 + i * 16));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function woodTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  const base = g.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, "#8d6741");
  base.addColorStop(1, "#6b4c2f");
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 256);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 140; i++) {
    const y = rnd() * 256;
    g.strokeStyle = `rgba(${40 + rnd() * 30},${25 + rnd() * 20},${10},${0.08 + rnd() * 0.14})`;
    g.lineWidth = 0.6 + rnd() * 2.2;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x * 0.004 + i) * 6 + (rnd() - 0.5) * 2);
    g.stroke();
  }
  for (let k = 0; k < 3; k++) {
    const kx = rnd() * 1024, ky = rnd() * 256;
    const rad = g.createRadialGradient(kx, ky, 1, kx, ky, 16);
    rad.addColorStop(0, "rgba(40,22,10,0.6)");
    rad.addColorStop(1, "rgba(40,22,10,0)");
    g.fillStyle = rad;
    g.fillRect(kx - 20, ky - 20, 40, 40);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/* ---------------- Sleeve ---------------- */
interface SleeveProps {
  release: ReleaseView;
  index: number;
  count: number;
  posRef: React.MutableRefObject<number>;
  detailed: boolean;
  cache: Map<string, THREE.Texture>;
  onClick: (i: number) => void;
}

const sleeveGeom = new THREE.BoxGeometry(S, S, T);
sleeveGeom.translate(0, S / 2, 0);

function Sleeve({ release, index, count, posRef, detailed, cache, onClick }: SleeveProps) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);

  const materials = useMemo(() => {
    const paper = new THREE.MeshStandardMaterial({ color: "#e9e4d8", roughness: 0.85 });
    const dominant = new THREE.Color(release.artwork.dominant ?? "#5a5a5a");
    const front = new THREE.MeshStandardMaterial({ color: detailed ? "#ffffff" : dominant, roughness: 0.62, metalness: 0 });
    const back = new THREE.MeshStandardMaterial({ color: detailed ? "#ffffff" : "#d8d3c6", roughness: 0.8 });
    return { paper, front, back };
  }, [release.artwork.dominant, detailed]);

  useEffect(() => {
    if (!detailed) return;
    let cancelled = false;
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const apply = (mat: THREE.MeshStandardMaterial, tex: THREE.Texture) => {
      if (cancelled) return;
      mat.map = tex;
      mat.color.set("#ffffff");
      mat.needsUpdate = true;
      invalidate();
    };
    const front = release.artwork.front;
    if (front) {
      const hit = cache.get(front);
      if (hit) apply(materials.front, hit);
      else
        loader?.load(front, (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = aniso;
          cache.set(front, t);
          apply(materials.front, t);
        });
    } else {
      const key = `generic:${release.id}`;
      const t = cache.get(key) ?? genericTexture(release);
      cache.set(key, t);
      apply(materials.front, t);
    }
    const backUrl = release.artwork.back;
    if (backUrl) {
      const hit = cache.get(backUrl);
      if (hit) apply(materials.back, hit);
      else
        loader?.load(backUrl, (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          cache.set(backUrl, t);
          apply(materials.back, t);
        });
    } else {
      const key = `back:${release.id}`;
      const t = cache.get(key) ?? backTexture(release);
      cache.set(key, t);
      apply(materials.back, t);
    }
    return () => {
      cancelled = true;
    };
  }, [detailed, release, materials, cache, gl, invalidate]);

  useEffect(() => () => {
    materials.front.dispose();
    materials.back.dispose();
    materials.paper.dispose();
  }, [materials]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const p = sleevePose(index, posRef.current, count);
    g.position.set(p.x * S, p.lift * S, -p.depth * DZ);
    g.rotation.set((-p.tilt * Math.PI) / 180, 0, (p.roll * Math.PI) / 180);
  });

  const mats = useMemo(() => [materials.paper, materials.paper, materials.paper, materials.paper, materials.front, materials.back], [materials]);

  return (
    <group ref={group}>
      <mesh
        geometry={sleeveGeom}
        material={mats}
        castShadow
        receiveShadow
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onClick(index);
        }}
      />
    </group>
  );
}

/* ---------------- Crate box ---------------- */
function CrateBox({ count }: { count: number }) {
  const wood = useMemo(() => woodTexture(), []);
  useEffect(() => () => wood.dispose(), [wood]);
  const depth = (count + 6) * DZ + 0.02;
  const W = S + 0.03;
  const wall = 0.014;
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: wood, roughness: 0.78, metalness: 0 }), [wood]);
  const darker = useMemo(() => new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85, color: "#9c8a78" }), [wood]);
  const zc = -depth / 2 + DZ * 3;
  return (
    <group>
      {/* floor */}
      <mesh position={[0, -wall / 2, zc]} receiveShadow material={darker}>
        <boxGeometry args={[W + wall * 2, wall, depth + wall * 2]} />
      </mesh>
      {/* sides */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (W / 2 + wall / 2), 0.11, zc]} castShadow receiveShadow material={mat}>
          <boxGeometry args={[wall, 0.22, depth + wall * 2]} />
        </mesh>
      ))}
      {/* back */}
      <mesh position={[0, 0.13, zc - depth / 2 - wall / 2]} castShadow receiveShadow material={darker}>
        <boxGeometry args={[W + wall * 2, 0.26, wall]} />
      </mesh>
      {/* front (lower, so records are visible) with hand hole suggestion */}
      <mesh position={[0, 0.055, zc + depth / 2 + wall / 2]} castShadow receiveShadow material={mat}>
        <boxGeometry args={[W + wall * 2, 0.11, wall]} />
      </mesh>
      <mesh position={[0, 0.075, zc + depth / 2 + wall + 0.0005]}>
        <planeGeometry args={[0.07, 0.022]} />
        <meshBasicMaterial color="#120c08" />
      </mesh>
    </group>
  );
}

function DemandBridge({ subscribe }: { subscribe: CrateRendererProps["motion"]["subscribe"] }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => subscribe(() => invalidate()), [subscribe, invalidate]);
  return null;
}

function Scene({ releases, activeIndex, motion, onSelect, onActivate }: CrateRendererProps) {
  const cache = useTextureCache();
  const handle = (i: number) => {
    if (motion.isDragging()) return;
    if (i === activeIndex) onActivate(i);
    else onSelect(i);
  };
  // Full textures for the front record, the next DETAIL + 4 behind it, and the one last sent to the back (offset −1).
  const detailedAt = (i: number) => cyclicOffset(i, activeIndex, releases.length) <= DETAIL + 4;
  return (
    <>
      <DemandBridge subscribe={motion.subscribe} />
      <ambientLight intensity={0.35} />
      <hemisphereLight args={["#ffe8cf", "#1a1410", 0.55]} />
      <directionalLight
        position={[0.35, 1.6, 0.7]}
        intensity={2.1}
        color="#fff1df"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-camera-left={-0.5}
        shadow-camera-right={0.5}
        shadow-camera-top={0.6}
        shadow-camera-bottom={-0.4}
      />
      <directionalLight position={[-0.8, 0.6, 0.4]} intensity={0.45} color="#b9c8ff" />
      <group position={[0, 0, 0]}>
        <CrateBox count={releases.length} />
        {releases.map((r, i) => (
          <Sleeve key={r.id} release={r} index={i} count={releases.length} posRef={motion.pos} detailed={detailedAt(i)} cache={cache} onClick={handle} />
        ))}
      </group>
      <ContactShadows position={[0, -0.0145, -0.12]} scale={1.4} blur={2.6} far={0.4} opacity={0.75} frames={1} />
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.015, 0]} receiveShadow>
        <planeGeometry args={[6, 6]} />
        <meshStandardMaterial color="#17130f" roughness={1} />
      </mesh>
    </>
  );
}

export function Crate3D(props: CrateRendererProps & { onFailure: () => void }) {
  const { onFailure, ...rest } = props;
  return (
    <div className="absolute inset-0" data-renderer="webgl">
      <Canvas
        frameloop="demand"
        shadows
        dpr={[1, 1.75]}
        gl={{ antialias: true, powerPreference: "high-performance", alpha: true }}
        camera={{ fov: 32, position: [0, 0.74, 0.66], near: 0.05, far: 10 }}
        onCreated={({ gl, camera }) => {
          camera.lookAt(0, 0.1, -0.13);
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            onFailure();
          });
        }}
        fallback={null}
        aria-hidden="true"
      >
        <Scene {...rest} />
      </Canvas>
    </div>
  );
}
