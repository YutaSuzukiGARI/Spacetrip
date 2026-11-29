import { Vector3, type PerspectiveCamera } from 'three';
import { BODIES, type BodyDef } from '../data/bodies';
import { formatDistance } from '../sim/units';
import { nameHtml } from './ruby';

interface LabelEl {
  def: BodyDef;
  el: HTMLButtonElement;
  name: HTMLSpanElement;
  dist: HTMLSpanElement;
}

/** 天体名ラベル（遠くて点にしか見えない天体も見つけられるように） */
export class Labels {
  private items: LabelEl[] = [];
  private arrow: HTMLDivElement;
  private v = new Vector3();
  visible = true;

  constructor(
    container: HTMLElement,
    onSelect: (id: string) => void,
    onWarp: (id: string) => void,
  ) {
    for (const def of BODIES) {
      const el = document.createElement('button');
      el.className = `label kind-${def.kind}`;
      el.type = 'button';
      el.style.setProperty('--c', def.color);
      el.setAttribute('aria-label', `${def.name}（ダブルクリックで ワープ）`);
      const dot = document.createElement('span');
      dot.className = 'dot';
      const name = document.createElement('span');
      name.className = 'name';
      name.innerHTML = nameHtml(def.name, def.reading);
      const dist = document.createElement('span');
      dist.className = 'ldist';
      el.append(dot, name, dist);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelect(def.id);
      });
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        onWarp(def.id);
      });
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      container.appendChild(el);
      this.items.push({ def, el, name, dist });
    }
    this.arrow = document.createElement('div');
    this.arrow.className = 'target-arrow';
    this.arrow.hidden = true;
    container.appendChild(this.arrow);
  }

  update(
    camera: PerspectiveCamera,
    positions: ReadonlyMap<string, Vector3>,
    ship: Vector3,
    selectedId: string | null,
    width: number,
    height: number,
  ): void {
    const focal = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    let arrowShown = false;

    for (const item of this.items) {
      const { def, el } = item;
      const p = positions.get(def.id)!;
      const rel = this.v.copy(p).sub(ship);
      const distance = rel.length();
      const selected = def.id === selectedId;

      let show = this.visible || selected;
      if (show && def.moon && !selected) {
        const parent = positions.get(def.moon.parent)!;
        show = ship.distanceTo(parent) < def.moon.radiusKm * 60;
      }

      // ビュー空間へ
      rel.applyMatrix4(camera.matrixWorldInverse);
      const inFront = rel.z < 0;
      const viewZ = -rel.z;
      const pxRadius = inFront ? (def.radiusKm / Math.max(viewZ, 1)) * focal : 0;
      // 画面上で大きく見えている天体には名前を重ねない
      if (pxRadius > 70) show = false;

      if (!show || !inFront) {
        el.hidden = true;
        if (selected && !inFront && pxRadius <= 70) arrowShown = this.placeArrow(rel, width, height, def);
        continue;
      }
      rel.applyMatrix4(camera.projectionMatrix);
      const sx = (rel.x * 0.5 + 0.5) * width;
      const sy = (-rel.y * 0.5 + 0.5) * height;
      const off = sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40;
      if (off) {
        el.hidden = true;
        if (selected) arrowShown = this.placeArrow(this.v.copy(p).sub(ship).applyMatrix4(camera.matrixWorldInverse), width, height, def);
        continue;
      }
      el.hidden = false;
      const lift = Math.min(pxRadius, 70);
      el.style.transform = `translate(${sx.toFixed(1)}px, ${(sy - lift).toFixed(1)}px)`;
      el.classList.toggle('selected', selected);
      el.classList.toggle('big', pxRadius > 6);
      el.style.zIndex = String(Math.round(1e6 - Math.log10(distance + 1) * 1e5));
      if (selected) item.dist.textContent = formatDistance(distance);
      else if (item.dist.textContent) item.dist.textContent = '';
    }
    this.arrow.hidden = !arrowShown;
  }

  /** 画面外の目的地を示す矢印 */
  private placeArrow(view: Vector3, width: number, height: number, def: BodyDef): boolean {
    let x = view.x;
    let y = -view.y;
    if (Math.abs(x) + Math.abs(y) < 1e-9) y = 1;
    const ang = Math.atan2(y, x);
    const margin = 48;
    const hw = width / 2 - margin;
    const hh = height / 2 - margin;
    const k = Math.min(hw / Math.abs(Math.cos(ang) || 1e-9), hh / Math.abs(Math.sin(ang) || 1e-9));
    const sx = width / 2 + Math.cos(ang) * k;
    const sy = height / 2 + Math.sin(ang) * k;
    this.arrow.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
    this.arrow.style.setProperty('--rot', `${ang}rad`);
    this.arrow.style.setProperty('--c', def.color);
    this.arrow.dataset.name = def.name;
    return true;
  }
}
