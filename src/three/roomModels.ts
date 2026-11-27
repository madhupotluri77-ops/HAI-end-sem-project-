import * as THREE from 'three';

export interface PresentationRoomParts {
  root: THREE.Group;
  micRingMaterial: THREE.MeshStandardMaterial;
  stageEdgeMaterial: THREE.MeshStandardMaterial;
  screenMaterial: THREE.MeshStandardMaterial;
  spotlightBeams: THREE.Mesh[];
  roomShellMaterial: THREE.MeshStandardMaterial;
  ceilingMaterial: THREE.MeshStandardMaterial;
}

export function buildPresentationRoomModels(opts: {
  woodTexture: THREE.Texture;
  acousticTexture: THREE.Texture;
  contactShadowTexture: THREE.Texture;
  screenTexture: THREE.Texture;
}): PresentationRoomParts {
  const root = new THREE.Group();

  // Shared calibrated PBR materials
  const walnutMat = new THREE.MeshStandardMaterial({
    map: opts.woodTexture,
    roughness: 0.48,
    metalness: 0.05,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    roughness: 0.35,
    metalness: 0.72,
  });

  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.92,
  });

  const brassAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.24,
    metalness: 0.88,
  });

  const stageEdgeMaterial = new THREE.MeshStandardMaterial({
    color: 0x4f46e5,
    emissive: 0x4338ca,
    emissiveIntensity: 0.85,
    roughness: 0.3,
    metalness: 0.2,
  });

  const roomShellMaterial = new THREE.MeshStandardMaterial({
    color: 0x1e2028,
    roughness: 0.86,
    metalness: 0.05,
  });

  const ceilingMaterial = new THREE.MeshStandardMaterial({
    color: 0x13141a,
    roughness: 0.9,
    metalness: 0.08,
  });

  // --------------------------------------------------------------------------
  // 1. Auditorium Room Envelope (Floor, Side Walls, Back Entrance Arch, Ceiling)
  // --------------------------------------------------------------------------
  const mainFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(32, 36),
    new THREE.MeshStandardMaterial({
      color: 0x26262b,
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  mainFloor.rotation.x = -Math.PI / 2;
  mainFloor.receiveShadow = true;
  root.add(mainFloor);

  // Carpeted center aisle runner leading toward the stage
  const aisleCarpet = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.02, 22),
    new THREE.MeshStandardMaterial({
      color: 0x312e81,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  aisleCarpet.position.set(0, 0.015, 5.2);
  aisleCarpet.receiveShadow = true;
  root.add(aisleCarpet);

  // Side Walls + Architectural Acoustic Ribs
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 11, 36), roomShellMaterial);
  leftWall.position.set(-14, 5.5, 2);
  leftWall.receiveShadow = true;
  root.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 11, 36), roomShellMaterial);
  rightWall.position.set(14, 5.5, 2);
  rightWall.receiveShadow = true;
  root.add(rightWall);

  // Back wall behind audience with double-door entrance portal
  const backWallLeft = new THREE.Mesh(new THREE.BoxGeometry(11.5, 11, 0.5), roomShellMaterial);
  backWallLeft.position.set(-8.25, 5.5, 18);
  root.add(backWallLeft);

  const backWallRight = new THREE.Mesh(new THREE.BoxGeometry(11.5, 11, 0.5), roomShellMaterial);
  backWallRight.position.set(8.25, 5.5, 18);
  root.add(backWallRight);

  const backWallTop = new THREE.Mesh(new THREE.BoxGeometry(5.5, 5.5, 0.5), roomShellMaterial);
  backWallTop.position.set(0, 8.25, 18);
  root.add(backWallTop);

  // Entrance frame trim
  const doorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.25, 0.7), brassAccentMat);
  doorFrameTop.position.set(0, 5.5, 18);
  root.add(doorFrameTop);

  // Ceiling
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(32, 36), ceilingMaterial);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 10.8, 2);
  root.add(ceiling);

  // Side wall architectural ribs (InstancedMesh > 10 repeated elements)
  const ribGeo = new THREE.BoxGeometry(0.28, 9.5, 0.35);
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0x7c5434,
    roughness: 0.6,
    metalness: 0.08,
  });
  const ribCount = 16;
  const ribInstances = new THREE.InstancedMesh(ribGeo, ribMat, ribCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    const zPos = -7 + i * 3.2;
    dummy.position.set(-13.65, 4.75, zPos);
    dummy.updateMatrix();
    ribInstances.setMatrixAt(i * 2, dummy.matrix);

    dummy.position.set(13.65, 4.75, zPos);
    dummy.updateMatrix();
    ribInstances.setMatrixAt(i * 2 + 1, dummy.matrix);
  }
  ribInstances.computeBoundingSphere();
  root.add(ribInstances);

  // --------------------------------------------------------------------------
  // 2. Tiered Presentation Stage & Acoustic Backdrop (Composite Group)
  // --------------------------------------------------------------------------
  const stageGroup = new THREE.Group();
  stageGroup.position.set(0, 0, -6.5);

  // Main upper stage deck
  const stageDeck = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.55, 7.2), walnutMat);
  stageDeck.position.set(0, 0.275, 0);
  stageDeck.receiveShadow = true;
  stageDeck.castShadow = true;
  stageGroup.add(stageDeck);

  // Front lower step
  const stageStep = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.26, 1.1), walnutMat);
  stageStep.position.set(0, 0.13, 4.05);
  stageStep.receiveShadow = true;
  stageGroup.add(stageStep);

  // Stage front LED accent lip
  const stageLedStrip = new THREE.Mesh(new THREE.BoxGeometry(16.52, 0.045, 0.08), stageEdgeMaterial);
  stageLedStrip.position.set(0, 0.53, 3.6);
  stageGroup.add(stageLedStrip);

  // Back Acoustic Slatted Wall
  const stageBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(28, 10.8, 0.45),
    new THREE.MeshStandardMaterial({
      map: opts.acousticTexture,
      roughness: 0.65,
      metalness: 0.05,
    })
  );
  stageBackWall.position.set(0, 5.4, -3.7);
  stageBackWall.receiveShadow = true;
  stageGroup.add(stageBackWall);

  // Side stage acoustic wings
  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 10.8, 7.4), darkTrimMat);
  leftWing.position.set(-8.4, 5.4, 0);
  stageGroup.add(leftWing);

  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 10.8, 7.4), darkTrimMat);
  rightWing.position.set(8.4, 5.4, 0);
  stageGroup.add(rightWing);

  // Suspended Wide Presentation Screen (Bezel + Screen Canvas + Mount Arms)
  const screenGroup = new THREE.Group();
  screenGroup.position.set(0, 4.45, -3.22);

  const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(9.8, 5.05, 0.18), darkTrimMat);
  screenBezel.castShadow = true;
  screenGroup.add(screenBezel);

  const screenInnerRim = new THREE.Mesh(new THREE.BoxGeometry(9.45, 4.7, 0.2), brushedSteelMat);
  screenGroup.add(screenInnerRim);

  const screenMaterial = new THREE.MeshStandardMaterial({
    map: opts.screenTexture,
    emissiveMap: opts.screenTexture,
    emissive: 0xffffff,
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.05,
  });
  const screenCanvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 4.45), screenMaterial);
  screenCanvasMesh.position.z = 0.11;
  screenGroup.add(screenCanvasMesh);

  stageGroup.add(screenGroup);
  root.add(stageGroup);

  // --------------------------------------------------------------------------
  // 3. Composite Speaker Podium (9-part architectural lectern on stage)
  // --------------------------------------------------------------------------
  const podiumGroup = new THREE.Group();
  podiumGroup.position.set(-1.35, 0.55, -4.6); // Grounded flush on top of stageDeck (y=0.55)
  podiumGroup.rotation.y = 0.16;

  // Contact shadow grounding plane
  const podiumShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 2.1),
    new THREE.MeshBasicMaterial({
      map: opts.contactShadowTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  podiumShadow.rotation.x = -Math.PI / 2;
  podiumShadow.position.y = 0.015;
  podiumGroup.add(podiumShadow);

  // 1. Steel base plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.07, 0.78), darkTrimMat);
  plinth.position.y = 0.035;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  podiumGroup.add(plinth);

  // 2. Walnut center column
  const column = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.05, 0.42), walnutMat);
  column.position.y = 0.595;
  column.castShadow = true;
  column.receiveShadow = true;
  podiumGroup.add(column);

  // 3. Front metallic inlay spine
  const frontSpine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.96, 0.44), brushedSteelMat);
  frontSpine.position.y = 0.6;
  podiumGroup.add(frontSpine);

  // 4. Angled lectern reading top
  const lecternTop = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.06, 0.66), walnutMat);
  lecternTop.position.set(0, 1.15, 0);
  lecternTop.rotation.x = 0.22; // tilted slightly toward speaker
  lecternTop.castShadow = true;
  podiumGroup.add(lecternTop);

  // 5. Paper stop lip
  const paperLip = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.05, 0.04), brassAccentMat);
  paperLip.position.set(0, 1.11, 0.31);
  paperLip.rotation.x = 0.22;
  podiumGroup.add(paperLip);

  // 6. Brushed steel side rails
  const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.075, 0.67), brushedSteelMat);
  leftRail.position.set(-0.52, 1.15, 0);
  leftRail.rotation.x = 0.22;
  podiumGroup.add(leftRail);

  const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.075, 0.67), brushedSteelMat);
  rightRail.position.set(0.52, 1.15, 0);
  rightRail.rotation.x = 0.22;
  podiumGroup.add(rightRail);

  // 7. Gooseneck Microphone (curved tube + capsule + glowing ring)
  const micCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, 1.19, -0.18),
    new THREE.Vector3(0.22, 1.38, -0.14),
    new THREE.Vector3(0.14, 1.48, -0.02),
    new THREE.Vector3(0.08, 1.46, 0.08),
  ]);
  const micNeck = new THREE.Mesh(
    new THREE.TubeGeometry(micCurve, 14, 0.012, 8, false),
    darkTrimMat
  );
  micNeck.castShadow = true;
  podiumGroup.add(micNeck);

  const micCapsule = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.022, 0.045, 6, 12),
    brushedSteelMat
  );
  micCapsule.position.set(0.08, 1.46, 0.09);
  micCapsule.rotation.x = Math.PI / 2.6;
  podiumGroup.add(micCapsule);

  const micRingMaterial = new THREE.MeshStandardMaterial({
    color: 0x6366f1,
    emissive: 0x6366f1,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });
  const micRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 8, 18), micRingMaterial);
  micRing.position.set(0.08, 1.45, 0.06);
  micRing.rotation.x = Math.PI / 2.6;
  podiumGroup.add(micRing);

  root.add(podiumGroup);

  // --------------------------------------------------------------------------
  // 4. Stage Confidence Monitor (in front of podium facing speaker)
  // --------------------------------------------------------------------------
  const monitorGroup = new THREE.Group();
  monitorGroup.position.set(0.85, 0.55, -3.55);
  monitorGroup.rotation.y = -0.25;

  const monChassis = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 0.44), darkTrimMat);
  monChassis.position.y = 0.18;
  monChassis.rotation.x = -0.45;
  monChassis.castShadow = true;
  monitorGroup.add(monChassis);

  const monDisplay = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 0.25),
    new THREE.MeshStandardMaterial({
      color: 0x312e81,
      emissive: 0x4f46e5,
      emissiveIntensity: 0.65,
      roughness: 0.15,
    })
  );
  monDisplay.position.set(0, 0.25, -0.17);
  monDisplay.rotation.set(-0.45 + Math.PI, 0, Math.PI);
  monitorGroup.add(monDisplay);

  root.add(monitorGroup);

  // --------------------------------------------------------------------------
  // 5. Overhead Stage Lighting Truss & 3 Composite Spotlight Cans
  // --------------------------------------------------------------------------
  const trussGroup = new THREE.Group();
  trussGroup.position.set(0, 8.6, -2.5);

  const trussBeam = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.22, 0.26), darkTrimMat);
  trussGroup.add(trussBeam);

  const spotlightBeams: THREE.Mesh[] = [];
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  [-4.2, -1.35, 3.8].forEach((sx) => {
    const canGroup = new THREE.Group();
    canGroup.position.set(sx, -0.24, 0);

    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.06), brushedSteelMat);
    canGroup.add(yoke);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.42, 14), darkTrimMat);
    barrel.position.y = -0.18;
    barrel.rotation.x = 0.35;
    canGroup.add(barrel);

    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 14),
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xfde68a,
        emissiveIntensity: 2.2,
      })
    );
    lens.position.set(0, -0.36, -0.07);
    lens.rotation.x = Math.PI / 2 + 0.35;
    canGroup.add(lens);

    // Subtle volumetric cone
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(1.9, 7.6, 20, 1, true),
      beamMat
    );
    beamCone.position.set(0, -3.7, -1.25);
    beamCone.rotation.x = 0.35;
    canGroup.add(beamCone);
    spotlightBeams.push(beamCone);

    trussGroup.add(canGroup);
  });

  root.add(trussGroup);

  // --------------------------------------------------------------------------
  // 6. Amphitheater Audience Seating (InstancedMesh for crisp 60fps rendering)
  // --------------------------------------------------------------------------
  const rows = 5;
  const seatsPerSide = 5; // 5 left of center aisle + 5 right = 10 per row = 50 seats total
  const totalSeats = rows * seatsPerSide * 2;

  const cushionGeo = new THREE.BoxGeometry(0.76, 0.14, 0.68);
  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.78,
    metalness: 0.05,
  });

  const backrestGeo = new THREE.BoxGeometry(0.76, 0.66, 0.13);
  const backrestMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.08,
  });

  const pedestalGeo = new THREE.CylinderGeometry(0.05, 0.1, 0.44, 8);

  const cushionMesh = new THREE.InstancedMesh(cushionGeo, cushionMat, totalSeats);
  const backrestMesh = new THREE.InstancedMesh(backrestGeo, backrestMat, totalSeats);
  const pedestalMesh = new THREE.InstancedMesh(pedestalGeo, darkTrimMat, totalSeats);

  cushionMesh.receiveShadow = true;
  backrestMesh.castShadow = true;
  backrestMesh.receiveShadow = true;

  let idx = 0;
  const seatColor = new THREE.Color();

  for (let r = 0; r < rows; r++) {
    const zBase = 1.6 + r * 2.15;
    const riserY = r * 0.24;

    // Tiered auditorium floor riser step per row
    if (r > 0) {
      const riserLeft = new THREE.Mesh(
        new THREE.BoxGeometry(9.6, riserY, 2.15),
        new THREE.MeshStandardMaterial({ color: 0x1f2026, roughness: 0.9 })
      );
      riserLeft.position.set(-6.4, riserY / 2, zBase + 0.1);
      riserLeft.receiveShadow = true;
      root.add(riserLeft);

      const riserRight = new THREE.Mesh(
        new THREE.BoxGeometry(9.6, riserY, 2.15),
        new THREE.MeshStandardMaterial({ color: 0x1f2026, roughness: 0.9 })
      );
      riserRight.position.set(6.4, riserY / 2, zBase + 0.1);
      riserRight.receiveShadow = true;
      root.add(riserRight);
    }

    for (let side = -1; side <= 1; side += 2) {
      for (let s = 0; s < seatsPerSide; s++) {
        const xPos = side * (2.35 + s * 1.15);
        const curveZ = zBase - s * 0.14; // slight amphitheater curve toward center stage
        const yaw = -side * (0.08 + s * 0.025);

        // Cushion
        dummy.position.set(xPos, riserY + 0.45, curveZ);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cushionMesh.setMatrixAt(idx, dummy.matrix);

        // Subtle tint variation across rows
        seatColor.setHSL(0.61, 0.24, 0.24 + (idx % 3) * 0.02);
        cushionMesh.setColorAt(idx, seatColor);

        // Backrest
        dummy.position.set(
          xPos - Math.sin(yaw) * 0.29,
          riserY + 0.78,
          curveZ + Math.cos(yaw) * 0.29
        );
        dummy.rotation.set(0.1, yaw, 0);
        dummy.updateMatrix();
        backrestMesh.setMatrixAt(idx, dummy.matrix);

        // Pedestal
        dummy.position.set(xPos, riserY + 0.22, curveZ);
        dummy.rotation.set(0, yaw, 0);
        dummy.updateMatrix();
        pedestalMesh.setMatrixAt(idx, dummy.matrix);

        idx++;
      }
    }
  }

  cushionMesh.computeBoundingSphere();
  backrestMesh.computeBoundingSphere();
  pedestalMesh.computeBoundingSphere();
  root.add(cushionMesh);
  root.add(backrestMesh);
  root.add(pedestalMesh);

  return {
    root,
    micRingMaterial,
    stageEdgeMaterial,
    screenMaterial,
    spotlightBeams,
    roomShellMaterial,
    ceilingMaterial,
  };
}
