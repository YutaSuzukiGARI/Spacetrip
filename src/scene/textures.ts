import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  UnsignedByteType,
  type Texture,
} from 'three';
import { TEXTURE_KEYS, generateTexture } from './textureRecipes';

/**
 * NASA の画像から作った地図（public/textures/*.jpg）。
 * 出典は README と画面の「あそびかた」に記載。読み込めないときはプログラムで描いた模様を使う。
 */
export const NASA_TEXTURES: ReadonlySet<string> = new Set([
  'earth',
  'earth-rough',
  'moon',
  'moon-bump',
  'mars',
  'jupiter',
  'saturn',
  'neptune',
  'pluto',
  'io',
  'europa',
  'ganymede',
  'titan',
]);

interface WorkerReply {
  id: number;
  key: string;
  width?: number;
  height?: number;
  data?: Uint8ClampedArray;
  error?: string;
}

interface Job {
  key: string;
  resolve: (t: DataTexture) => void;
  reject: (e: Error) => void;
}

const LINEAR_KEYS = new Set(['earth-rough', 'moon-bump']);
const RING_KEYS = new Set(['saturn-rings', 'uranus-rings']);

function toTexture(key: string, width: number, height: number, data: Uint8ClampedArray, anisotropy: number): DataTexture {
  const tex = new DataTexture(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), width, height, RGBAFormat, UnsignedByteType);
  tex.colorSpace = LINEAR_KEYS.has(key) ? NoColorSpace : SRGBColorSpace;
  tex.wrapS = RING_KEYS.has(key) ? ClampToEdgeWrapping : RepeatWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * テクスチャ生成を Web Worker に分散させるプール。
 * Worker が使えない環境ではメインスレッドで順番に生成する。
 */
export class TextureFactory {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private queue: Array<Job & { id: number }> = [];
  private pending = new Map<number, Job>();
  private nextId = 1;
  private cache = new Map<string, Promise<Texture>>();
  private loader = new TextureLoader();
  readonly anisotropy: number;
  total = 0;
  done = 0;
  onProgress: ((done: number, total: number) => void) | null = null;

  constructor(anisotropy: number) {
    this.anisotropy = anisotropy;
    const count = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    try {
      for (let i = 0; i < count; i++) {
        const w = new Worker(new URL('./texture.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (ev: MessageEvent<WorkerReply>) => this.handleReply(w, ev.data);
        w.onerror = (ev) => {
          ev.preventDefault();
          this.fallbackAll();
        };
        this.workers.push(w);
        this.idle.push(w);
      }
    } catch {
      this.workers = [];
      this.idle = [];
    }
  }

  get(key: string): Promise<Texture> {
    const hit = this.cache.get(key);
    if (hit) return hit;
    this.total++;
    this.onProgress?.(this.done, this.total);
    const source = NASA_TEXTURES.has(key)
      ? this.loadNasa(key).catch((e: unknown) => {
          if (!TEXTURE_KEYS.includes(key)) throw e;
          return this.generate(key);
        })
      : this.generate(key);
    const promise = source.then((t) => {
      this.done++;
      this.onProgress?.(this.done, this.total);
      return t;
    });
    this.cache.set(key, promise);
    return promise;
  }

  private async loadNasa(key: string): Promise<Texture> {
    const tex = await this.loader.loadAsync(`${import.meta.env.BASE_URL}textures/${key}.jpg`);
    tex.colorSpace = LINEAR_KEYS.has(key) ? NoColorSpace : SRGBColorSpace;
    tex.wrapS = RepeatWrapping;
    tex.wrapT = ClampToEdgeWrapping;
    tex.anisotropy = this.anisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  private generate(key: string): Promise<DataTexture> {
    return new Promise<DataTexture>((resolve, reject) => {
      const job = { id: this.nextId++, key, resolve, reject };
      this.queue.push(job);
      if (this.workers.length === 0) this.pumpMainThread();
      else this.pump();
    });
  }

  private pump(): void {
    while (this.idle.length > 0 && this.queue.length > 0) {
      const w = this.idle.pop()!;
      const job = this.queue.shift()!;
      this.pending.set(job.id, job);
      w.postMessage({ id: job.id, key: job.key });
    }
  }

  private handleReply(w: Worker, msg: WorkerReply): void {
    const job = this.pending.get(msg.id);
    this.pending.delete(msg.id);
    this.idle.push(w);
    if (job) {
      if (msg.error || !msg.data || !msg.width || !msg.height) job.reject(new Error(msg.error ?? 'texture failed'));
      else job.resolve(toTexture(job.key, msg.width, msg.height, msg.data, this.anisotropy));
    }
    this.pump();
  }

  /** Worker の起動に失敗した場合はメインスレッドで生成し直す */
  private fallbackAll(): void {
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.idle = [];
    for (const job of this.pending.values()) this.queue.unshift({ ...job, id: this.nextId++ });
    this.pending.clear();
    this.pumpMainThread();
  }

  private mainBusy = false;

  private pumpMainThread(): void {
    if (this.mainBusy) return;
    const job = this.queue.shift();
    if (!job) return;
    this.mainBusy = true;
    setTimeout(() => {
      try {
        const t = generateTexture(job.key);
        job.resolve(toTexture(job.key, t.width, t.height, t.data, this.anisotropy));
      } catch (e) {
        job.reject(e as Error);
      }
      this.mainBusy = false;
      this.pumpMainThread();
    }, 0);
  }

  dispose(): void {
    for (const w of this.workers) w.terminate();
  }
}
