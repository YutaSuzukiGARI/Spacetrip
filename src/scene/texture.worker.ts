/// <reference lib="webworker" />
import { generateTexture } from './textureRecipes';

interface Request {
  id: number;
  key: string;
}

self.onmessage = (ev: MessageEvent<Request>) => {
  const { id, key } = ev.data;
  try {
    const tex = generateTexture(key);
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(
      { id, key, width: tex.width, height: tex.height, data: tex.data },
      [tex.data.buffer],
    );
  } catch (err) {
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id, key, error: String(err) });
  }
};
