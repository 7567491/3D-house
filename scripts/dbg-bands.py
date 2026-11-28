import sys
from PIL import Image

for path in sys.argv[1:]:
    im = Image.open(path).convert('RGB')
    w, h = im.size
    px = im.load()
    print(f"\n{path}  {w}x{h}")
    for i, name in enumerate(['顶 0-20%', '上 20-40%', '中 40-60%', '下 60-80%', '底 80-100%']):
        y0, y1 = int(h * i / 5), int(h * (i + 1) / 5)
        r = g = b = n = 0
        for y in range(y0, y1, 3):
            for x in range(0, w, 3):
                p = px[x, y]
                r += p[0]; g += p[1]; b += p[2]; n += 1
        r, g, b = r / n, g / n, b / n
        # 蓝>红 → 偏天空；红>蓝 → 偏暖(室内灰泥/木地板)
        tone = '偏蓝(像天空)' if b - r > 6 else ('偏暖' if r - b > 6 else '中性')
        print(f"  {name}: RGB({r:5.1f},{g:5.1f},{b:5.1f}) 亮度{(r+g+b)/3/255*100:5.1f}%  {tone}")
