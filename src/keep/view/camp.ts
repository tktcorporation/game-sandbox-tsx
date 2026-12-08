import * as THREE from "three";
import { UI } from "../../ringfall/view/palette";
import { GATE, TABLES, type Station } from "../sim/camp";
import type { Placed } from "../sim/layouts";
import { drawPlan } from "./plan";

/*
 * The camp's stations drawn (sim/camp.ts): the plan table, its top the fort's plan with the
 * player's own defence on it; the barracks table, a rack top; the sortie gate, a lit frame round
 * the hall's door to the lobby. A ring on the floor round each, lit while the player is within
 * reach. Shown only in the camp; draws only.
 */

const LEG = 0.12;

export class CampProps {
  readonly group = new THREE.Group();
  private plan = document.createElement("canvas");
  private planTex: THREE.CanvasTexture;
  private rings = new Map<Station, THREE.MeshBasicMaterial>();
  private glow: THREE.MeshStandardMaterial;
  private time = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.group.visible = false;
    const wood = new THREE.MeshStandardMaterial({ color: new THREE.Color(UI.slateDim) });
    const top = new THREE.MeshStandardMaterial({ color: new THREE.Color(UI.night) });
    this.planTex = new THREE.CanvasTexture(this.plan);
    this.planTex.colorSpace = THREE.SRGBColorSpace;
    this.planTex.anisotropy = 4;
    const planTop = new THREE.MeshStandardMaterial({ map: this.planTex, emissive: new THREE.Color(UI.white), emissiveMap: this.planTex, emissiveIntensity: 0.55 });

    for (const t of TABLES) {
      const w = t.x1 - t.x0, d = t.z1 - t.z0, cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), wood);
      slab.position.set(cx, t.h - 0.05, cz);
      slab.castShadow = slab.receiveShadow = true;
      this.group.add(slab);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(LEG, t.h - 0.1, LEG), wood);
        leg.position.set(cx + sx * (w / 2 - LEG), (t.h - 0.1) / 2, cz + sz * (d / 2 - LEG));
        leg.castShadow = true;
        this.group.add(leg);
      }
      // The top: the plan on the plan table, a dark rack on the barracks.
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.12, d - 0.12).rotateX(-Math.PI / 2), t.id === "defence" ? planTop : top);
      face.position.set(cx, t.h + 0.002, cz);
      this.group.add(face);
      this.ring(t.id, cx, cz, Math.max(w, d) / 2 + 1.1);
    }
    // The gate: a lit frame round the door, posts and a lintel, on the hall's side of the wall.
    this.glow = new THREE.MeshStandardMaterial({ color: new THREE.Color(UI.own), emissive: new THREE.Color(UI.ownBright), emissiveIntensity: 0.8 });
    const z = GATE.face - 0.11, half = GATE.w / 2;
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.2, 0.22), this.glow);
      post.position.set(GATE.x + sx * (half + 0.11), 1.6, z);
      this.group.add(post);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(GATE.w + 0.44, 0.22, 0.22), this.glow);
    lintel.position.set(GATE.x, 3.2, z);
    this.group.add(lintel);
    const light = new THREE.PointLight(new THREE.Color(UI.ownBright), 6, 7, 1.6);
    light.position.set(GATE.x, 2.6, z - 1);
    this.group.add(light);
    this.ring("attack", GATE.x, GATE.z - 0.4, 1.6);
  }

  /** A ring on the floor round a station: faint, bright while it is within reach. */
  private ring(id: Station, x: number, z: number, r: number) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(UI.hot), transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(r - 0.08, r, 48).rotateX(-Math.PI / 2), m);
    mesh.position.set(x, 0.02, z);
    this.group.add(mesh);
    this.rings.set(id, m);
  }

  /** Draws the player's own defence onto the plan table's top. */
  setPlan(soldiers: Placed[]) {
    drawPlan(this.plan, 480, 400, { soldiers, entry: -1, sight: true });
    this.planTex.needsUpdate = true;
  }

  show(on: boolean) {
    this.group.visible = on;
  }

  /** The rings lit by the station within reach, the gate breathing. */
  draw(dt: number, near: Station | null) {
    this.time += dt;
    for (const [id, m] of this.rings) m.opacity = id === near ? 0.95 : 0.22;
    this.glow.emissiveIntensity = 0.7 + 0.25 * Math.sin(this.time * 2.2) + (near === "attack" ? 0.5 : 0);
  }
}
