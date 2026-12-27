import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import './scene3d.css';

/** Draggable 3D receipt and magnifying glass. Shows `fallback` if WebGL is unavailable. */
export interface SceneItem { label: string; action?: () => void; upload?: boolean }

/** Scrolls to the nth finding card and opens its source clause. */
export function revealFinding(selector: string, index: number) {
  const card = document.querySelectorAll<HTMLElement>(selector)[index];
  if (!card) return;
  const quote = card.querySelector('details');
  if (quote) quote.open = true;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('fp-flash');
  setTimeout(() => card.classList.remove('fp-flash'), 2000);
}

interface Props { items: SceneItem[]; hint: string; onFile?: (f: File) => void; fallback?: ReactNode }

export default function Scene3D({ items, hint, onFile, fallback = null }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [problem, setProblem] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const shown = items.slice(0, 5);
  const latest = useRef(shown);
  latest.current = shown;
  const key = shown.map(i => i.label).join('|');
  const run = (i: number) => {
    const item = latest.current[i];
    if (item?.upload) input.current?.click(); else item?.action?.();
  };
  const take = (f?: File) => {
    if (!f || !onFile) return;
    const ok = /\.pdf$/i.test(f.name);
    setProblem(ok ? '' : 'Choose a .pdf file.');
    if (ok) onFile(f);
  };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
    camera.position.z = 8.4;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x777788, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(3, 4, 6);
    scene.add(sun);

    const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.35, ...extra });
    const all = new THREE.Group();
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };

    // Receipt with a torn lower edge
    const paper = new THREE.Shape();
    paper.moveTo(-1.3, 2);
    paper.lineTo(1.3, 2);
    paper.lineTo(1.3, -1.9);
    for (let i = 1; i <= 8; i++) paper.lineTo(1.3 - i * 0.325, i % 2 ? -2.15 : -1.9);
    paper.closePath();
    const receipt = new THREE.Group();
    receipt.position.set(-0.55, 0.1, -0.4);
    receipt.rotation.z = 0.1;
    add(receipt, new THREE.ExtrudeGeometry(paper, { depth: 0.14, bevelEnabled: false }), mat(0xffffff));
    const art = document.createElement('canvas');
    art.width = 520; art.height = 720;
    const pen = art.getContext('2d')!;
    const paint = (active: number) => {
      pen.clearRect(0, 0, 520, 720);
      latest.current.forEach((item, i) => {
        const top = 60 + i * 120;
        pen.fillStyle = i === active ? '#DFF24F' : '#E9EDEC';
        pen.fillRect(30, top, 460, 100);
        pen.fillStyle = '#121413';
        pen.font = '600 50px Outfit, Arial, sans-serif';
        let text = item.label;
        while (pen.measureText(text).width > 430 && text.length > 4) text = text.slice(0, -2).trimEnd() + '…';
        if (text.endsWith('……')) text = text.slice(0, -1);
        pen.fillText(text, 46, top + 67);
      });
    };
    paint(-1);
    const texture = new THREE.CanvasTexture(art);
    texture.colorSpace = THREE.SRGBColorSpace;
    const face = add(receipt, new THREE.PlaneGeometry(2.6, 3.6),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true }), 0, 0.05, 0.16);
    all.add(receipt);

    // Magnifying glass
    const glass = new THREE.Group();
    glass.position.set(1.1, -1.2, 0.8);
    glass.scale.setScalar(0.62);
    add(glass, new THREE.TorusGeometry(1.05, 0.16, 24, 80), mat(0x121413, { metalness: 0.5 }));
    add(glass, new THREE.CircleGeometry(1, 64), mat(0xdff24f, { transparent: true, opacity: 0.28, roughness: 0.05, side: THREE.DoubleSide }));
    const handle = add(glass, new THREE.CapsuleGeometry(0.22, 1.1, 8, 24), mat(0xb5a8fb), 1.27, -1.27);
    handle.rotation.z = Math.PI / 4;
    all.add(glass);
    scene.add(all);

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let drag: { x: number; y: number } | null = null;
    let ry = -0.15, rx = 0.05, frame = 0, active = -1, travelled = 0;
    const ray = new THREE.Raycaster();
    const goal = new THREE.Vector3(1.1, -1.2, 0.8);
    const canvas = renderer.domElement;
    const rowAt = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      const uv = ray.intersectObject(face)[0]?.uv;
      if (!uv) return -1;
      const i = Math.floor(((1 - uv.y) * 720 - 60) / 120);
      return i >= 0 && i < latest.current.length ? i : -1;
    };
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; travelled = 0; canvas.setPointerCapture(e.pointerId); };
    const up = (e: PointerEvent) => {
      const i = drag && travelled < 6 && e.type === 'pointerup' ? rowAt(e) : -1;
      drag = null;
      if (i >= 0) run(i);
    };
    const move = (e: PointerEvent) => {
      if (!drag) {
        const i = rowAt(e);
        canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
        if (i !== active) {
          active = i;
          paint(i);
          texture.needsUpdate = true;
          if (i >= 0) {
            const y = 1.8 - ((110 + i * 120) / 720) * 3.6 + 0.05;
            goal.copy(all.worldToLocal(receipt.localToWorld(new THREE.Vector3(1, y, 1))));
          }
        }
        return;
      }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      travelled += Math.abs(dx) + Math.abs(dy);
      ry = Math.max(-1, Math.min(1, ry + dx * 0.01));
      rx = Math.max(-0.6, Math.min(0.6, rx + dy * 0.01));
      drag = { x: e.clientX, y: e.clientY };
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    const size = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.updateProjectionMatrix();
    });
    size.observe(el);

    const tick = (t: number) => {
      const idle = still || drag || active >= 0 ? 0 : Math.sin(t / 1400) * 0.1;
      all.rotation.set(rx, ry + idle, 0);
      glass.position.lerp(goal, still ? 1 : 0.12);
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      scene.traverse(o => {
        if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      });
      texture.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [key]);

  if (failed) return <>{fallback}</>;
  return (
    <div className="fp-scene" onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); take(e.dataTransfer.files[0]); }}>
      <div ref={host} className="fp-three" aria-hidden />
      <p>{problem || hint}</p>
      {shown.map((item, i) => <button key={item.label + i} className="fp-scene-key" onClick={() => run(i)}>{item.label}</button>)}
      <input ref={input} type="file" accept=".pdf,application/pdf" hidden
        onChange={e => { take(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
