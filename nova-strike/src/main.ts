import './style.css';
import { Game } from './game';
import { installDebug } from './debug';

function hasWebGL2(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

const loading = document.getElementById('loading')!;
if (!hasWebGL2()) {
  loading.innerHTML = 'この ブラウザでは 3D（WebGL2）が つかえません。<br />さいしんの Chrome / Edge / Safari / Firefox で あそんでね。';
} else {
  try {
    const game = new Game(document.getElementById('scene') as HTMLCanvasElement);
    installDebug(game);
    loading.classList.add('done');
    setTimeout(() => loading.remove(), 600);
  } catch (err) {
    console.error(err);
    loading.textContent = 'よみこみに しっぱいしました。ページを よみなおしてね。';
  }
}
