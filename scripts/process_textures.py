"""NASA の画像を、アプリ用の正距円筒テクスチャ（JPEG）に変換する。"""
import sys
from PIL import Image, ImageFilter, ImageEnhance
import numpy as np

src_nasa, src_3d, out = sys.argv[1], sys.argv[2], sys.argv[3]

def save(im, name, size, q=86):
    im = im.convert('RGB').resize(size, Image.LANCZOS)
    im.save(f'{out}/{name}.jpg', quality=q, optimize=True, progressive=True)
    print(name, im.size)

def fill_black_edges(im, thresh=40):
    a = np.asarray(im.convert('RGB')).astype(np.int32).copy()
    h, w, _ = a.shape
    dark = a.sum(axis=2) < thresh
    for x in range(w):
        col = dark[:, x]
        # 上端・下端の欠けを、最も近い有効な画素でうめる
        top = 0
        while top < h // 4 and col[top]:
            top += 1
        if top < h // 4:
            a[:top, x] = a[top, x]
        bot = h - 1
        while bot > h * 3 // 4 and col[bot]:
            bot -= 1
        if bot > h * 3 // 4:
            a[bot + 1:, x] = a[bot, x]
    return Image.fromarray(a.astype(np.uint8))

# 地球：Blue Marble（NASA Goddard SVS #2915）
bm = Image.open(f'{src_nasa}/bluemarble-2048.png').convert('RGB')
save(bm, 'earth', (2048, 1024))
# 海は光を反射しやすい（ラフネス低）。海＝青が強く暗い画素
a = np.asarray(bm.resize((1024, 512), Image.LANCZOS)).astype(np.float32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
water = (b > r * 1.15) & (b > g * 0.95) & (r + g + b < 360)
rough = np.where(water, 80, 235).astype(np.uint8)
Image.fromarray(rough).filter(ImageFilter.GaussianBlur(1.2)).convert('RGB').save(f'{out}/earth-rough.jpg', quality=88)
print('earth-rough')

# 月：LRO カラー（NASA SVS CGI Moon Kit #4720）と標高（LOLA）
moon = Image.open(f'{src_nasa}/moon_color.tif')
save(moon, 'moon', (2048, 1024))
save(Image.open(f'{src_nasa}/ldem_3_8bit.jpg').convert('L'), 'moon-bump', (1024, 512), q=90)

# NASA 3D Resources
save(Image.open(f'{src_3d}/Mars.jpg'), 'mars', (1440, 720))
save(Image.open(f'{src_3d}/Jupiter.jpg').filter(ImageFilter.SMOOTH), 'jupiter', (1440, 720))
# 土星：元画像は色が強すぎるので、カッシーニの自然色に近い淡い黄土色へ
sat = Image.open(f'{src_3d}/Saturn.jpg').convert('RGB')
sat = ImageEnhance.Color(sat).enhance(0.42)
sat = ImageEnhance.Brightness(sat).enhance(0.96)
sa = np.asarray(sat).astype(np.float32)
tint = np.array([1.0, 0.93, 0.78])
sa = np.clip(sa * tint + np.array([12, 8, 0]), 0, 255)
save(Image.fromarray(sa.astype(np.uint8)).filter(ImageFilter.SMOOTH), 'saturn', (1440, 720))
save(Image.open(f'{src_3d}/Neptune.jpg').filter(ImageFilter.SMOOTH), 'neptune', (1024, 512))
save(Image.open(f'{src_3d}/Pluto.jpg'), 'pluto', (1024, 512))
# イオ：(B) は欠けがないが色が強調されているので、彩度を落として自然な色に近づける
save(ImageEnhance.Color(Image.open(f'{src_3d}/Jupiter_-_Io__B_.jpg').convert('RGB')).enhance(0.6), 'io', (1024, 512))

def tint_gray(path, lo, hi):
    g = np.asarray(Image.open(path).convert('L')).astype(np.float32) / 255
    lo, hi = np.array(lo, np.float32), np.array(hi, np.float32)
    rgb = lo + (hi - lo) * g[..., None]
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))

# エウロパ・ガニメデは白黒の地図なので、実際の色あいをのせる
save(tint_gray(f'{src_3d}/Jupiter_-_Europa.jpg', (120, 70, 45), (238, 230, 215)), 'europa', (1024, 512))
save(tint_gray(f'{src_3d}/Jupiter_-_Ganymede.jpg', (70, 62, 55), (205, 198, 188)), 'ganymede', (1024, 512))
# タイタン：もやの色。元画像は鮮やかすぎるので落ち着いた橙色に
save(ImageEnhance.Color(Image.open(f'{src_3d}/Saturn_-_Titan.jpg').convert('RGB')).enhance(0.62), 'titan', (512, 256))
