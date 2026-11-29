import './style.css';
import { App } from './app';

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const canvas = document.getElementById('scene') as HTMLCanvasElement;

if (!webglAvailable()) {
  document.getElementById('intro')!.innerHTML =
    '<div class="intro-card"><h1>WebGL が使えません</h1><p>このアプリは 3D 表示に WebGL を使います。最新のブラウザで開くか、ハードウェアアクセラレーションを有効にしてください。</p></div>';
} else {
  const app = new App(canvas);
  app.start();
  // 開発時のデバッグ用
  (window as unknown as { spacetrip: App }).spacetrip = app;
}
