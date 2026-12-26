import { badge } from "./badge";
import { useEffect, useRef, useState } from "react";

import { RotateCcw } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import { weekday, calendar, precise, type Row } from "./market";

export default function Terrain({ rows, choose }: { rows: Row[]; choose: (id: string) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const [unsupported, error] = useState(false);
  const [reset, setReset] = useState(0);
  const [info, hover] = useState("");
  useEffect(() => {
    const el = holder.current!;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2", {
      antialias: true,
      alpha: true,
    });
    if (!context) {
      error(true);
      return;
    }
    const renderer = new THREE.WebGLRenderer({
      canvas,
      context,
      alpha: true,
      antialias: true,
    });
    el.appendChild(canvas);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-7, 7, 5, -5, 0.1, 100);
    camera.position.set(4, 19, 16);
    const controls = new OrbitControls(camera, canvas);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = 0.99;
    controls.minAzimuthAngle = -0.7;
    controls.maxAzimuthAngle = 0.7;
    const light = new THREE.DirectionalLight(0xffffff, 2.2);
    light.position.set(-4, 10, 3);
    scene.add(light, new THREE.AmbientLight(0xffffff, 1.85));
    const geo = new RoundedBoxGeometry(1.14, 1, 0.82, 2, 0.055);
    const mat = new THREE.MeshLambertMaterial();
    const bars = new THREE.InstancedMesh(geo, mat, rows.length * 7);
    const labels: { tag: HTMLSpanElement; pos: THREE.Vector3 }[] = [];
    function label(x: number, z: number, text: string, herb?: Row) {
      const tag = document.createElement("span");
      if (herb) {
        const img = document.createElement("img");
        img.src = badge(herb);
        tag.append(img);
        tag.title = herb.name;
        tag.className = "itemtag";
      }
      tag.append(text);
      el.appendChild(tag);
      labels.push({ tag, pos: new THREE.Vector3(x, 0, z) });
    }
    rows.forEach((r, i) => {
      const z = i - (rows.length - 1) / 2;
      label(-5.32, z, r.name, r);
      r.cells.forEach((c, j) => {
        const h = c.price ? 0.26 + (1 + c.level) * 1.02 : 0.045;
        const x = (j - 3) * 1.28;
        bars.setMatrixAt(
          i * 7 + j,
          new THREE.Matrix4().makeScale(1, h, 1).setPosition(x, h / 2, z),
        );
        bars.setColorAt(i * 7 + j, new THREE.Color(c.color));
        if (!i) label(x, rows.length / 2 + 0.47, weekday(c.day));
      });
    });
    scene.add(bars);
    function render() {
      renderer.render(scene, camera);
      for (const { pos, tag } of labels) {
        const p = pos.clone().project(camera);
        tag.style.left = 50 + 50 * p.x + "%";
        tag.style.top = 50 - 50 * p.y + "%";
      }
    }
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      const s = Math.min(w / 14.6, h / 10.9);
      camera.left = -w / (2 * s) - 0.65;
      camera.right = w / (2 * s) - 0.65;
      camera.top = h / (2 * s) + 0.65;
      camera.bottom = -h / (2 * s) + 0.65;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(w, h, false);
      render();
    });
    observer.observe(el);
    controls.addEventListener("change", render);
    const ray = new THREE.Raycaster();
    function pick(e: PointerEvent) {
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(
          (2 * (e.clientX - box.left)) / box.width - 1,
          1 - (2 * (e.clientY - box.top)) / box.height,
        ),
        camera,
      );
      const index = ray.intersectObject(bars)[0]?.instanceId;
      if (index === undefined) {
        hover("");
        return;
      }
      const r = rows[Math.floor(index / 7)]!,
        c = r.cells[index % 7]!;
      hover(r.name + " · " + calendar(c.day) + " · " + precise(c.price));
      return r.id;
    }
    let downX = 0,
      downY = 0;
    canvas.onpointermove = pick;
    canvas.onpointerdown = (e) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    canvas.onpointerup = (e) => {
      const id = pick(e);
      if (id && Math.hypot(e.clientX - downX, e.clientY - downY) < 5) choose(id);
    };
    canvas.onpointerleave = () => hover("");
    return () => {
      observer.disconnect();
      controls.dispose();
      bars.dispose();
      geo.dispose();
      mat.dispose();
      renderer.dispose();
      el.replaceChildren();
    };
  }, [rows, reset, choose]);
  return (
    <div className="terrain">
      <div ref={holder} className="world" />
      <button className="icon home" onClick={() => setReset((x) => x + 1)} title="Reset view">
        <RotateCcw size={16} />
      </button>
      <p>
        {unsupported
          ? "WebGL 2 unavailable. Switch to 2D for all prices."
          : info || "Drag to rotate · Select a bar to inspect an item"}
      </p>
    </div>
  );
}
