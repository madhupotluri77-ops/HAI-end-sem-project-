import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  DoorOpen,
  Mic2,
  Eye,
  LayoutDashboard,
  Maximize2,
  Sliders,
  X,
} from 'lucide-react';
import {
  createAcousticWallTexture,
  createContactShadowTexture,
  createPresentationScreenController,
  createWoodFloorTexture,
  PresentationScreenController,
} from '../three/roomTextures';
import { buildPresentationRoomModels, PresentationRoomParts } from '../three/roomModels';

export type RoomStation =
  | 'lobby'
  | 'podium'
  | 'audience_pov'
  | 'balcony'
  | 'panorama'
  | 'booth';

interface CameraPreset {
  id: RoomStation;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  scrollWaypoints: {
    positions: [number, number, number][];
    targets: [number, number, number][];
  };
}

export const ROOM_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'lobby',
    label: 'Entrance Aisle',
    position: [0.35, 2.5, 15.0],
    target: [0, 2.55, -5.5],
    scrollWaypoints: {
      positions: [
        [0.35, 2.55, 15.4],
        [-0.75, 2.25, 5.4],
        [-2.35, 2.08, -1.1],
      ],
      targets: [
        [0, 2.55, -5.5],
        [-0.25, 2.35, -5.5],
        [-0.45, 2.2, -5.8],
      ],
    },
  },
  {
    id: 'podium',
    label: 'Stage Podium',
    position: [-2.75, 2.15, -1.55],
    target: [-0.3, 2.25, -6.1],
    scrollWaypoints: {
      positions: [
        [-2.75, 2.15, -1.55],
        [-2.05, 2.12, -4.1],
        [-1.15, 2.08, -5.45],
      ],
      targets: [
        [-0.3, 2.25, -6.1],
        [0.15, 1.85, -3.5],
        [0.35, 1.35, 5.5],
      ],
    },
  },
  {
    id: 'audience_pov',
    label: 'Mic POV',
    position: [-1.15, 2.08, -5.45],
    target: [0.35, 1.35, 5.5],
    scrollWaypoints: {
      positions: [
        [-1.15, 2.08, -5.45],
        [-0.35, 2.2, -4.0],
        [0.65, 2.35, -2.4],
      ],
      targets: [
        [0.35, 1.35, 5.5],
        [0, 1.55, 6.2],
        [0, 1.8, 7.5],
      ],
    },
  },
  {
    id: 'balcony',
    label: 'Coach Balcony',
    position: [6.2, 4.1, 4.5],
    target: [-0.35, 2.4, -5.6],
    scrollWaypoints: {
      positions: [
        [6.4, 4.3, 5.2],
        [3.6, 3.05, 1.2],
        [1.1, 2.2, -2.1],
      ],
      targets: [
        [-0.35, 2.4, -5.6],
        [-0.5, 2.2, -5.4],
        [-0.95, 2.1, -5.3],
      ],
    },
  },
  {
    id: 'panorama',
    label: 'Auditorium',
    position: [-7.2, 4.8, 9.2],
    target: [0, 2.3, -4.6],
    scrollWaypoints: {
      positions: [
        [-7.2, 4.85, 9.5],
        [-4.5, 3.45, 3.6],
        [-1.65, 2.2, -1.6],
      ],
      targets: [
        [0, 2.3, -4.6],
        [-0.35, 2.2, -5.2],
        [0, 2.3, -5.6],
      ],
    },
  },
  {
    id: 'booth',
    label: 'Control Booth',
    position: [7.8, 5.4, 12.6],
    target: [0, 2.2, -3.5],
    scrollWaypoints: {
      positions: [
        [7.8, 5.4, 12.6],
        [5.2, 3.85, 5.8],
        [2.5, 2.45, -0.2],
      ],
      targets: [
        [0, 2.2, -3.5],
        [-0.2, 2.2, -4.8],
        [-0.5, 2.2, -5.5],
      ],
    },
  },
];

const PRESET_MAP: Record<RoomStation, CameraPreset> = ROOM_CAMERA_PRESETS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<RoomStation, CameraPreset>
);

// Pre-built smooth Catmull-Rom curves per station (zero per-frame allocations)
const STATION_CURVES: Record<
  RoomStation,
  { posCurve: THREE.CatmullRomCurve3; targetCurve: THREE.CatmullRomCurve3 }
> = ROOM_CAMERA_PRESETS.reduce((acc, preset) => {
  acc[preset.id] = {
    posCurve: new THREE.CatmullRomCurve3(
      preset.scrollWaypoints.positions.map((p) => new THREE.Vector3(...p))
    ),
    targetCurve: new THREE.CatmullRomCurve3(
      preset.scrollWaypoints.targets.map((t) => new THREE.Vector3(...t))
    ),
  };
  return acc;
}, {} as Record<RoomStation, { posCurve: THREE.CatmullRomCurve3; targetCurve: THREE.CatmullRomCurve3 }>);

// Pre-allocated scratch vectors for zero-GC animation ticks
const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software|mesa offscreen|angle.*swiftshader/i.test(
      renderer
    );
  } catch {
    return true;
  }
}

function afterDraw(renderer: THREE.WebGLRenderer, fn: () => void): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync =
    typeof gl.fenceSync === 'function'
      ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      : null;
  gl.flush();
  const start = performance.now();

  const poll = () => {
    if (!sync || typeof gl.clientWaitSync !== 'function') {
      window.setTimeout(fn, 80);
      return;
    }
    const status = gl.clientWaitSync(sync, 0, 0);
    if (status === gl.WAIT_FAILED || performance.now() - start > 1500) {
      gl.deleteSync(sync);
      fn();
    } else if (status === gl.TIMEOUT_EXPIRED) {
      requestAnimationFrame(poll);
    } else {
      gl.deleteSync(sync);
      window.setTimeout(fn, 80);
    }
  };

  requestAnimationFrame(poll);
}

interface PresentationRoomCanvasProps {
  station: RoomStation;
  talkName: string;
  stageLabel: string;
  isRecording: boolean;
  isDarkMode: boolean;
  isExplorerMode: boolean;
  onSelectStation: (station: RoomStation) => void;
  onExitExplorer: () => void;
}

export const PresentationRoomCanvas: React.FC<PresentationRoomCanvasProps> = ({
  station,
  talkName,
  stageLabel,
  isRecording,
  isDarkMode,
  isExplorerMode,
  onSelectStation,
  onExitExplorer,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [isDockCollapsed, setIsDockCollapsed] = useState(false);

  // Refs synced from React props into the stable Three.js render loop
  const stationRef = useRef<RoomStation>(station);
  const isGlidingRef = useRef<boolean>(false);
  const isRecordingRef = useRef<boolean>(isRecording);
  const isDarkModeRef = useRef<boolean>(isDarkMode);
  const isExplorerRef = useRef<boolean>(isExplorerMode);

  // Continuous scroll + pointer state refs (zero React re-renders during scroll)
  const targetScrollRef = useRef<number>(0);
  const smoothScrollRef = useRef<number>(0);
  const pointerTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerSmoothRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    hemiLight: THREE.HemisphereLight;
    podiumSpot: THREE.SpotLight;
    stageFillSpot: THREE.SpotLight;
    parts: PresentationRoomParts;
    screenController: PresentationScreenController;
    controls: OrbitControls;
  } | null>(null);

  // Sync station changes -> trigger smooth glide
  useEffect(() => {
    stationRef.current = station;
    isGlidingRef.current = true;
  }, [station]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    isExplorerRef.current = isExplorerMode;
    if (sceneRefs.current) {
      sceneRefs.current.controls.enabled = isExplorerMode;
      if (isExplorerMode) {
        isGlidingRef.current = true;
      }
    }
  }, [isExplorerMode]);

  // Track window scroll & pointer parallax smoothly in refs
  useEffect(() => {
    const updateScrollProgress = () => {
      const docEl = document.documentElement;
      const maxScroll = docEl.scrollHeight - window.innerHeight;
      if (maxScroll > 8) {
        targetScrollRef.current = THREE.MathUtils.clamp(window.scrollY / maxScroll, 0, 1);
      } else {
        targetScrollRef.current = 0;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (window.innerWidth <= 0 || window.innerHeight <= 0) return;
      pointerTargetRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerTargetRef.current.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };

    updateScrollProgress();
    window.addEventListener('scroll', updateScrollProgress, { passive: true });
    window.addEventListener('resize', updateScrollProgress, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    return () => {
      window.removeEventListener('scroll', updateScrollProgress);
      window.removeEventListener('resize', updateScrollProgress);
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, []);

  // Sync dynamic presentation screen & room lighting theme without rebuilding Three.js
  useEffect(() => {
    isDarkModeRef.current = isDarkMode;
    const refs = sceneRefs.current;
    if (!refs) return;

    const { scene, hemiLight, parts, screenController } = refs;
    screenController.update({
      talkName,
      stageLabel,
      isRecording,
      isDarkMode,
    });

    if (isDarkMode) {
      const bg = new THREE.Color(0x0c0e14);
      scene.background = bg;
      scene.fog = new THREE.FogExp2(0x0c0e14, 0.017);
      hemiLight.color.setHex(0xc7d2fe);
      hemiLight.groundColor.setHex(0x1c1917);
      hemiLight.intensity = 0.72;
      parts.roomShellMaterial.color.setHex(0x1c1e26);
      parts.ceilingMaterial.color.setHex(0x121319);
    } else {
      const bg = new THREE.Color(0xdbe3ef);
      scene.background = bg;
      scene.fog = new THREE.FogExp2(0xdbe3ef, 0.013);
      hemiLight.color.setHex(0xf8fafc);
      hemiLight.groundColor.setHex(0x64748b);
      hemiLight.intensity = 1.25;
      parts.roomShellMaterial.color.setHex(0x6d7788);
      parts.ceilingMaterial.color.setHex(0x475569);
    }
  }, [talkName, stageLabel, isRecording, isDarkMode]);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const initialBgHex = isDarkModeRef.current ? 0x0c0e14 : 0xdbe3ef;
    scene.background = new THREE.Color(initialBgHex);
    scene.fog = new THREE.FogExp2(initialBgHex, isDarkModeRef.current ? 0.017 : 0.013);

    // Procedural studio/auditorium reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.6;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.15, 90);
    const initialPreset = PRESET_MAP[stationRef.current] || PRESET_MAP.lobby;
    camera.position.set(...initialPreset.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.4;
    controls.maxDistance = 26;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.enabled = isExplorerRef.current;
    controls.update();

    // Never fight the user when they start dragging in Explorer mode
    const handleControlsStart = () => {
      isGlidingRef.current = false;
    };
    controls.addEventListener('start', handleControlsStart);

    // Lighting rig
    const hemiLight = new THREE.HemisphereLight(
      isDarkModeRef.current ? 0xc7d2fe : 0xf8fafc,
      isDarkModeRef.current ? 0x1c1917 : 0x64748b,
      isDarkModeRef.current ? 0.72 : 1.25
    );
    scene.add(hemiLight);

    const keyDirLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    keyDirLight.position.set(6, 11, 8);
    if (!isSoftwareGl) {
      keyDirLight.castShadow = true;
      keyDirLight.shadow.mapSize.set(1024, 1024);
      keyDirLight.shadow.camera.near = 1;
      keyDirLight.shadow.camera.far = 36;
      keyDirLight.shadow.camera.left = -12;
      keyDirLight.shadow.camera.right = 12;
      keyDirLight.shadow.camera.top = 12;
      keyDirLight.shadow.camera.bottom = -12;
      keyDirLight.shadow.bias = -0.0005;
    }
    scene.add(keyDirLight);

    const podiumSpot = new THREE.SpotLight(0xfef3c7, 32, 22, Math.PI / 4.2, 0.48, 1.4);
    podiumSpot.position.set(-1.35, 8.2, -2.5);
    podiumSpot.target.position.set(-1.35, 0.55, -4.6);
    scene.add(podiumSpot);
    scene.add(podiumSpot.target);

    const stageFillSpot = new THREE.SpotLight(0x818cf8, 22, 24, Math.PI / 3.5, 0.55, 1.4);
    stageFillSpot.position.set(3.8, 8.2, -2.5);
    stageFillSpot.target.position.set(0.5, 1.2, -5.5);
    scene.add(stageFillSpot);
    scene.add(stageFillSpot.target);

    // Procedural Textures + Models
    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const woodTexture = createWoodFloorTexture(maxAnisotropy);
    const acousticTexture = createAcousticWallTexture(maxAnisotropy);
    const contactShadowTexture = createContactShadowTexture();
    const screenController = createPresentationScreenController(maxAnisotropy);

    screenController.update({
      talkName,
      stageLabel,
      isRecording: isRecordingRef.current,
      isDarkMode: isDarkModeRef.current,
    });

    const parts = buildPresentationRoomModels({
      woodTexture,
      acousticTexture,
      contactShadowTexture,
      screenTexture: screenController.texture,
    });

    if (!isDarkModeRef.current) {
      parts.roomShellMaterial.color.setHex(0x6d7788);
      parts.ceilingMaterial.color.setHex(0x475569);
    }

    scene.add(parts.root);

    sceneRefs.current = {
      scene,
      hemiLight,
      podiumSpot,
      stageFillSpot,
      parts,
      screenController,
      controls,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ResizeObserver for crisp layout transitions
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, entry.contentRect.width);
      const h = Math.max(1, entry.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop
    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = now * 0.001;

      // Recompute scroll progress safely in case dynamic page height changed without scroll event
      const docEl = document.documentElement;
      const maxScroll = docEl.scrollHeight - window.innerHeight;
      if (maxScroll > 8) {
        targetScrollRef.current = THREE.MathUtils.clamp(window.scrollY / maxScroll, 0, 1);
      } else {
        targetScrollRef.current = 0;
      }

      const scrollLambda = isSoftwareGl ? 8.0 : 5.5;
      smoothScrollRef.current = THREE.MathUtils.damp(
        smoothScrollRef.current,
        targetScrollRef.current,
        scrollLambda,
        dt
      );
      pointerSmoothRef.current.x = THREE.MathUtils.damp(
        pointerSmoothRef.current.x,
        pointerTargetRef.current.x,
        4.5,
        dt
      );
      pointerSmoothRef.current.y = THREE.MathUtils.damp(
        pointerSmoothRef.current.y,
        pointerTargetRef.current.y,
        4.5,
        dt
      );

      if (!isExplorerRef.current) {
        // Normal UI mode: continuous scroll-driven walkthrough + subtle parallax & breathing motion
        const curves = STATION_CURVES[stationRef.current] || STATION_CURVES.lobby;
        const t = THREE.MathUtils.clamp(smoothScrollRef.current, 0, 1);
        curves.posCurve.getPoint(t, _desiredPos);
        curves.targetCurve.getPoint(t, _desiredTarget);

        // Add subtle ambient float + cursor parallax so the presentation room feels alive
        const driftX = Math.sin(elapsed * 0.42) * 0.16 + pointerSmoothRef.current.x * 0.48;
        const driftY = Math.cos(elapsed * 0.34) * 0.07 + pointerSmoothRef.current.y * 0.24;
        _desiredPos.x += driftX;
        _desiredPos.y += driftY;
        _desiredTarget.x += pointerSmoothRef.current.x * 0.3;
        _desiredTarget.y += pointerSmoothRef.current.y * 0.15;

        const camLambda = isSoftwareGl ? 7.0 : 4.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, camLambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, camLambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, camLambda, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, camLambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, camLambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, camLambda, dt);
      } else if (isGlidingRef.current) {
        // Explorer mode: smooth glide to selected camera preset, cancelled on user drag
        const preset = PRESET_MAP[stationRef.current] || PRESET_MAP.lobby;
        _desiredPos.set(...preset.position);
        _desiredTarget.set(...preset.target);

        const lambda = isSoftwareGl ? 6.0 : 3.8;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, lambda, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, lambda, dt);

        if (
          camera.position.distanceTo(_desiredPos) < 0.035 &&
          controls.target.distanceTo(_desiredTarget) < 0.035
        ) {
          camera.position.copy(_desiredPos);
          controls.target.copy(_desiredTarget);
          isGlidingRef.current = false;
        }
      }

      // Live stage spotlight sway & subtle scroll-reactive illumination
      const beamCount = parts.spotlightBeams.length;
      for (let i = 0; i < beamCount; i++) {
        const beam = parts.spotlightBeams[i];
        const phase = elapsed * 0.55 + i * 1.45 + smoothScrollRef.current * 1.2;
        beam.rotation.z = Math.sin(phase) * 0.055;
      }

      stageFillSpot.target.position.x =
        0.5 + Math.sin(elapsed * 0.45 + smoothScrollRef.current * 2.0) * 1.4;

      // Gentle ambient breathing on stage lights & live mic glow
      if (isRecordingRef.current) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.5);
        parts.micRingMaterial.color.setHex(0xf43f5e);
        parts.micRingMaterial.emissive.setHex(0xe11d48);
        parts.micRingMaterial.emissiveIntensity = 1.1 + pulse * 1.4;
        parts.stageEdgeMaterial.color.setHex(0xe11d48);
        parts.stageEdgeMaterial.emissive.setHex(0xbe123c);
        parts.stageEdgeMaterial.emissiveIntensity = 0.8 + pulse * 0.5;
        podiumSpot.intensity = 34 + pulse * 6;
      } else {
        const breath = 0.5 + 0.5 * Math.sin(elapsed * 1.6);
        parts.micRingMaterial.color.setHex(0x6366f1);
        parts.micRingMaterial.emissive.setHex(0x6366f1);
        parts.micRingMaterial.emissiveIntensity = 1.0 + breath * 0.5;
        parts.stageEdgeMaterial.color.setHex(0x4f46e5);
        parts.stageEdgeMaterial.emissive.setHex(0x4338ca);
        parts.stageEdgeMaterial.emissiveIntensity =
          0.7 + breath * 0.25 + smoothScrollRef.current * 0.3;
        podiumSpot.intensity = 30 + breath * 3 + smoothScrollRef.current * 5;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(renderer, tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(renderer, tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlsStart);
      controls.dispose();

      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m?.dispose());
        }
      });

      woodTexture.dispose();
      acousticTexture.dispose();
      contactShadowTexture.dispose();
      screenController.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRefs.current = null;
    };
  }, []);

  const iconForPreset = (id: RoomStation) => {
    switch (id) {
      case 'lobby':
        return <DoorOpen className="w-3.5 h-3.5" />;
      case 'podium':
        return <Mic2 className="w-3.5 h-3.5" />;
      case 'audience_pov':
        return <Eye className="w-3.5 h-3.5" />;
      case 'balcony':
        return <LayoutDashboard className="w-3.5 h-3.5" />;
      case 'panorama':
        return <Maximize2 className="w-3.5 h-3.5" />;
      case 'booth':
        return <Sliders className="w-3.5 h-3.5" />;
    }
  };

  return (
    <>
      {/* Full-viewport 3D Presentation Room Layer */}
      <div
        ref={mountRef}
        aria-hidden={!isExplorerMode}
        className={`fixed inset-0 z-0 transition-opacity duration-300 ${
          isExplorerMode
            ? 'pointer-events-auto cursor-grab active:cursor-grabbing'
            : 'pointer-events-none'
        }`}
      >
        {webglUnavailable && (
          <div
            className={`w-full h-full ${
              isDarkMode
                ? 'bg-gradient-to-b from-slate-950 via-indigo-950/60 to-stone-950'
                : 'bg-gradient-to-b from-slate-200 via-indigo-100/70 to-stone-200'
            }`}
          />
        )}
      </div>

      {/* Collapsible Bottom Camera Dock (Only visible in 3D Room Explorer Mode) */}
      {isExplorerMode && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-3xl">
          <div className="bg-white/95 dark:bg-stone-900/95 border border-stone-200 dark:border-stone-700 rounded-2xl shadow-xl px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-600 text-white">
                  <Compass className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-stone-900 dark:text-stone-100">
                    3D Presentation Room
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Drag to look around · Scroll to zoom · Pick a room viewpoint
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsDockCollapsed((prev) => !prev)}
                  title={isDockCollapsed ? 'Show viewpoints' : 'Collapse dock'}
                  className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                >
                  {isDockCollapsed ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onExitExplorer}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Return to App</span>
                </button>
              </div>
            </div>

            {!isDockCollapsed && (
              <div className="mt-2.5 pt-2.5 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center gap-1.5">
                {ROOM_CAMERA_PRESETS.map((preset) => {
                  const active = station === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectStation(preset.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-stone-700'
                      }`}
                    >
                      {iconForPreset(preset.id)}
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
