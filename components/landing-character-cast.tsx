"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type * as THREE from "three";
import styles from "./landing-character-cast.module.css";

const CAST = [
  {
    name: "Tobi",
    file: "/models/cast/tobi.glb",
    walkSpeed: 0.476,
    stage: "#f6c3b1",
    kind: "Axolotl in a raincoat",
    credit: "YIIYA original, sculpted in code. Not made by the generator.",
    prompt:
      "a friendly teal axolotl character standing in a yellow raincoat and coral rubber boots, smooth vinyl toy finish",
  },
  {
    name: "Sprout",
    file: "/models/cast/sprout.glb",
    walkSpeed: 0.45,
    stage: "#f4d880",
    kind: "Tree spirit",
    credit: "YIIYA original, sculpted in code. Not made by the generator.",
    prompt:
      "a small tree spirit character with a carved wooden face, a round crown of overlapping leaves and a moss scarf",
  },
  {
    name: "Nova",
    file: "/models/cast/nova.glb",
    walkSpeed: 0.6,
    stage: "#ffb692",
    kind: "Space explorer",
    credit: "YIIYA original, sculpted in code. Not made by the generator.",
    prompt:
      "a small space explorer character in a cream padded suit with a glossy dark visor, blue boots and a coral backpack",
  },
  {
    name: "Dino",
    file: "/models/cast/dino.glb",
    walkSpeed: 0.309,
    stage: "#cbb9f4",
    kind: "Young stegosaurus",
    credit: "YIIYA original, sculpted in code. Not made by the generator.",
    prompt:
      "a friendly young purple stegosaurus standing on four legs, two rows of orange back plates, cream belly and tail spikes, smooth vinyl toy finish",
  },
];

type Status = "loading" | "ready" | "unavailable";
type Motion = "Idle" | "Walk" | "Wave";
/** Radius of the circle a character walks, in stage units. */
const WALK_RADIUS = 0.42;

/** Interactive showcase. Each model loads when it is first needed. */
export function LandingCharacterCast() {
  const host = useRef<HTMLDivElement>(null);
  const selected = useRef(0);
  const meshMode = useRef(false);
  const api = useRef<{
    select: () => void;
    mesh: () => void;
    turn: () => void;
    play: (motion: Motion) => void;
  } | null>(null);
  const [active, setActive] = useState(0);
  const [meshView, setMeshView] = useState(false);
  const [motion, setMotion] = useState<Motion>("Idle");
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let cleanup = () => {};

    void (async () => {
      const T = await import("three");
      const { GLTFLoader } = await import(
        "three/examples/jsm/loaders/GLTFLoader.js"
      );
      const { RoomEnvironment } = await import(
        "three/examples/jsm/environments/RoomEnvironment.js"
      );
      if (disposed) return;

      const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.toneMapping = T.NeutralToneMapping;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      element.appendChild(renderer.domElement);

      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(26, 1, 0.1, 60);
      const pmrem = new T.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      const environment = pmrem.fromScene(room, 0.04);
      room.dispose();
      pmrem.dispose();
      scene.environment = environment.texture;
      scene.environmentIntensity = 0.55;

      const key = new T.DirectionalLight(0xfff1e0, 2.1);
      key.position.set(-3, 6, 5);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      Object.assign(key.shadow.camera, {
        left: -2.2,
        right: 2.2,
        top: 2.8,
        bottom: -1.6,
        near: 1,
        far: 16,
      });
      key.shadow.normalBias = 0.02;
      key.shadow.radius = 6;
      scene.add(key);
      const rim = new T.DirectionalLight(0xffffff, 1.3);
      rim.position.set(3.5, 4, -4);
      scene.add(rim);

      const floorGeometry = new T.PlaneGeometry(14, 14);
      const floorMaterial = new T.ShadowMaterial({ opacity: 0.22 });
      const floor = new T.Mesh(floorGeometry, floorMaterial);
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      scene.add(floor);

      const wire = new T.MeshBasicMaterial({
        color: 0x1d1a26,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
      });
      type Figure = {
        root: THREE.Group;
        scale: number;
        length: number; // nose to tail, in stage units
        mixer: THREE.AnimationMixer | null;
        clips: Map<string, THREE.AnimationAction>;
      };
      const figures = new Map<number, Figure>();
      const pending = new Map<number, Promise<Figure>>();
      const wires: THREE.Mesh[] = [];
      const loader = new GLTFLoader();
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

      function release(root: THREE.Object3D) {
        root.traverse((o) => {
          if (!(o instanceof T.Mesh)) return;
          o.geometry.dispose();
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            for (const value of Object.values(m))
              if (value instanceof T.Texture) value.dispose();
            m.dispose();
          }
        });
      }

      function load(index: number) {
        const known = pending.get(index);
        if (known) return known;
        const job = loader.loadAsync(CAST[index].file).then((gltf) => {
          if (disposed) {
            release(gltf.scene);
            throw new Error("closed");
          }
          const model = gltf.scene;
          const box = new T.Box3().setFromObject(model);
          const size = box.getSize(new T.Vector3());
          const centre = box.getCenter(new T.Vector3());
          // The last limit keeps long animals on the stage when they turn side on.
          const scale = Math.min(2 / size.y, 2 / size.x, 2.5 / size.z);
          model.scale.multiplyScalar(scale);
          model.position.set(
            -centre.x * scale,
            -box.min.y * scale,
            -centre.z * scale,
          );
          const solid: THREE.Mesh[] = [];
          model.traverse((o) => {
            if (o instanceof T.Mesh) solid.push(o);
          });
          for (const mesh of solid) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            let overlay: THREE.Mesh;
            if (mesh instanceof T.SkinnedMesh) {
              mesh.frustumCulled = false; // bounds do not follow the skeleton
              const skinned = new T.SkinnedMesh(mesh.geometry, wire);
              skinned.bind(mesh.skeleton, mesh.bindMatrix);
              skinned.frustumCulled = false;
              overlay = skinned;
            } else overlay = new T.Mesh(mesh.geometry, wire);
            overlay.visible = meshMode.current;
            mesh.add(overlay);
            wires.push(overlay);
          }
          const root = new T.Group();
          root.add(model);
          root.visible = false;
          scene.add(root);
          const mixer = gltf.animations.length
            ? new T.AnimationMixer(model)
            : null;
          const clips = new Map<string, THREE.AnimationAction>();
          if (mixer)
            for (const clip of gltf.animations)
              clips.set(clip.name, mixer.clipAction(clip));
          const wave = clips.get("Wave");
          if (wave) {
            wave.setLoop(T.LoopOnce, 1);
            wave.clampWhenFinished = true;
            mixer?.addEventListener("finished", () => {
              if (shown === index && doing === "Wave") play("Idle");
            });
          }
          const figure: Figure = {
            root,
            scale,
            length: size.z * scale,
            mixer,
            clips,
          };
          figures.set(index, figure);
          return figure;
        });
        pending.set(index, job);
        job.catch(() => pending.delete(index)); // choosing it again retries
        return job;
      }

      let turn = 0;
      let turnGoal = 0;
      let shown = -1;
      let enteredAt = 0;
      let frame = 0;
      let onScreen = true;

      let stageWidth = 4;
      let doing: Motion = "Idle";
      let walked = 0; // angle around the walking circle
      let away = 0; // 0 standing in the middle, 1 out on the circle
      let last = 0;

      function play(next: Motion) {
        const figure = figures.get(shown);
        if (!figure?.mixer) return;
        const from = figure.clips.get(doing);
        const to = figure.clips.get(next);
        if (!to) return;
        if (from !== to || !to.isRunning()) {
          to.reset().setEffectiveWeight(1).fadeIn(0.28).play();
          if (from && from !== to) from.fadeOut(0.28);
        }
        if (next === "Walk" && away < 0.02) walked = 0;
        doing = next;
        setMotion(next);
        run();
      }

      /** Ambient movement respects the reduced-motion setting; a pressed button may still play. */
      const moving = () => !reduced.matches || doing !== "Idle" || away > 0.01;

      function draw(now: number) {
        const figure = figures.get(shown);
        const step = last ? Math.min(0.05, (now - last) / 1000) : 0;
        last = now;
        if (figure) {
          const { root, mixer, scale, length } = figure;
          // Long characters shrink on narrow screens so the whole walk stays in view.
          const fit = Math.min(
            1,
            (stageWidth * 0.92) / (length + 2 * WALK_RADIUS),
          );
          const still = reduced.matches;
          const t = now / 1000;
          turn = still ? turnGoal : turn + (turnGoal - turn) * 0.16;
          const enter = still ? 1 : Math.min(1, (now - enteredAt) / 520);
          root.scale.setScalar(
            fit * (0.86 + 0.14 * (1 - Math.pow(1 - enter, 4))),
          );
          const walking = doing === "Walk";
          away += ((walking ? 1 : 0) - away) * Math.min(1, step * 5);
          if (walking)
            walked +=
              (step * CAST[shown].walkSpeed * scale * fit) / WALK_RADIUS;
          root.position.set(
            Math.sin(walked) * WALK_RADIUS * away,
            0,
            (Math.cos(walked) - 1) * WALK_RADIUS * away + 0.2 * away,
          );
          const rest = turn - 0.16 + (still ? 0 : Math.sin(t * 0.6) * 0.16);
          const heading = turn + walked + Math.PI / 2;
          const gap = Math.atan2(
            Math.sin(heading - rest),
            Math.cos(heading - rest),
          );
          root.rotation.y = rest + gap * away;
          mixer?.update(step);
        }
        renderer.render(scene, camera);
        if (element)
          element.dataset.renderedTriangles = String(
            renderer.info.render.triangles,
          );
      }
      function loop(now: number) {
        draw(now);
        frame = moving() ? requestAnimationFrame(loop) : 0;
      }
      /** Animate only while the stage can be seen; otherwise draw on request. */
      function run() {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0; // do not jump ahead after a pause
        if (onScreen && !document.hidden && moving())
          frame = requestAnimationFrame(loop);
        else draw(performance.now());
      }

      async function select() {
        const index = selected.current;
        if (!figures.has(index)) setStatus("loading");
        try {
          await load(index);
        } catch {
          if (!disposed && selected.current === index) {
            figures.forEach((f) => (f.root.visible = false));
            shown = -1;
            run();
            setStatus("unavailable");
          }
          return;
        }
        if (disposed || selected.current !== index) return;
        figures.forEach((f, i) => {
          f.root.visible = i === index;
          f.mixer?.stopAllAction();
        });
        shown = index;
        turn = turnGoal = walked = away = 0;
        doing = "Idle";
        setMotion("Idle");
        enteredAt = performance.now();
        if (element) element.dataset.character = CAST[index].name;
        setStatus("ready");
        play("Idle");
        if (!reduced.matches) play("Wave"); // say hello
        run();
      }

      function resize() {
        if (!element) return;
        const { width, height } = element.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height);
        camera.aspect = width / height;
        const half = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
        const distance = Math.max(2.5 / 2 / half, 2.35 / 2 / half / camera.aspect);
        stageWidth = 2 * half * distance * camera.aspect;
        camera.position.set(0, 1.35, distance + 0.5);
        camera.lookAt(0, 0.97, 0);
        camera.updateProjectionMatrix();
        if (!frame) draw(performance.now());
      }

      let pointerX: number | null = null;
      const down = (e: PointerEvent) => {
        pointerX = e.clientX;
        element.setPointerCapture(e.pointerId);
      };
      const move = (e: PointerEvent) => {
        if (pointerX === null) return;
        turnGoal += (e.clientX - pointerX) * 0.012;
        pointerX = e.clientX;
        if (!frame) draw(performance.now());
      };
      const up = () => {
        pointerX = null;
      };
      const lost = (e: Event) => {
        e.preventDefault();
        cancelAnimationFrame(frame);
        setStatus("unavailable");
      };
      const pointerEnds = [
        "pointerup",
        "pointercancel",
        "lostpointercapture",
      ] as const;
      element.addEventListener("pointerdown", down);
      element.addEventListener("pointermove", move);
      pointerEnds.forEach((n) => element.addEventListener(n, up));
      renderer.domElement.addEventListener("webglcontextlost", lost);
      document.addEventListener("visibilitychange", run);
      reduced.addEventListener("change", run);
      const sizes = new ResizeObserver(resize);
      sizes.observe(element);
      const sight = new IntersectionObserver(([entry]) => {
        onScreen = entry.isIntersecting;
        run();
      });
      sight.observe(element);

      api.current = {
        select: () => void select(),
        mesh: () => {
          wires.forEach((w) => (w.visible = meshMode.current));
          if (!frame) draw(performance.now());
        },
        turn: () => {
          turnGoal += Math.PI / 4;
          if (!frame) draw(performance.now());
        },
        play,
      };
      cleanup = () => {
        api.current = null;
        cancelAnimationFrame(frame);
        sizes.disconnect();
        sight.disconnect();
        document.removeEventListener("visibilitychange", run);
        reduced.removeEventListener("change", run);
        element.removeEventListener("pointerdown", down);
        element.removeEventListener("pointermove", move);
        pointerEnds.forEach((n) => element.removeEventListener(n, up));
        renderer.domElement.removeEventListener("webglcontextlost", lost);
        figures.forEach((f) => {
          f.mixer?.stopAllAction();
          release(f.root);
        });
        floorGeometry.dispose();
        floorMaterial.dispose();
        wire.dispose();
        environment.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
      resize();
      await select();
    })().catch(() => {
      if (!disposed) setStatus("unavailable");
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  function choose(index: number) {
    const next = (index + CAST.length) % CAST.length;
    if (next === selected.current && status === "ready") return;
    selected.current = next;
    setActive(next);
    api.current?.select();
  }
  function toggleMesh() {
    meshMode.current = !meshMode.current;
    setMeshView(meshMode.current);
    api.current?.mesh();
  }
  const current = CAST[active];
  return (
    <section
      className={styles.cast}
      aria-label="Character slideshow"
      aria-roledescription="carousel"
    >
      <div className={styles.stage} style={{ backgroundColor: current.stage }}>
        <div
          ref={host}
          className={styles.canvas}
          role="img"
          aria-label={`Interactive 3D character: ${current.name}, ${current.kind}`}
        />
        {status !== "ready" && (
          <p className={styles.fallback} role="status">
            {status === "loading"
              ? `Loading ${current.name}…`
              : `${current.name} could not load. Choose a character below to try again.`}
          </p>
        )}
        <div className={styles.controls}>
          {current.walkSpeed > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  api.current?.play(motion === "Walk" ? "Idle" : "Walk")
                }
                aria-pressed={motion === "Walk"}
                disabled={status !== "ready"}
              >
                Walk
              </button>
              <button
                type="button"
                onClick={() => api.current?.play("Wave")}
                disabled={status !== "ready"}
              >
                Wave
              </button>
            </>
          )}
          <button
            type="button"
            onClick={toggleMesh}
            aria-pressed={meshView}
            aria-label="Mesh view"
            disabled={status !== "ready"}
          >
            Mesh
          </button>
          <button
            type="button"
            onClick={() => api.current?.turn()}
            disabled={status !== "ready"}
            aria-label="Rotate character display"
          >
            Turn ↻
          </button>
        </div>
      </div>
      <div className={styles.featured}>
        <div aria-live="polite" aria-atomic="true">
          <h2 style={{ color: current.stage }}>{current.name}</h2>
          <p>
            {current.kind} · {active + 1} / {CAST.length}
          </p>
        </div>
        <div className={styles.navigation}>
          <button
            type="button"
            onClick={() => choose(active - 1)}
            aria-label="Previous character"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => choose(active + 1)}
            aria-label="Next character"
          >
            →
          </button>
        </div>
      </div>
      <div className={styles.roster} aria-label="Choose a character">
        {CAST.map((c, i) => (
          <button
            type="button"
            key={c.name}
            onClick={() => choose(i)}
            aria-pressed={active === i}
            className={styles.character}
            style={{ "--cast-color": c.stage } as React.CSSProperties}
          >
            <span className={styles.dot} aria-hidden="true" />
            <span>{c.name}</span>
          </button>
        ))}
      </div>
      <Link
        className={styles.create}
        href={`/app?prompt=${encodeURIComponent(current.prompt)}`}
      >
        Create with this idea <span aria-hidden="true">↗</span>
      </Link>
      <p className={styles.caption}>{current.credit}</p>
    </section>
  );
}
