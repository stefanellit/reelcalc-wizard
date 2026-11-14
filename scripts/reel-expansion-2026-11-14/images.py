from pathlib import Path
from urllib.parse import urlsplit, urljoin
from concurrent.futures import ThreadPoolExecutor
import hashlib, io, json, re
import urllib.request
from PIL import Image, ImageOps

root = Path(__file__).resolve().parents[2]
work = root / 'research/reel-expansion-2026-11-14'
assets = root / 'assets/reel-expansion-2026-11-14'
assets.mkdir(parents=True, exist_ok=True)
reg = work / 'images.json'
images = json.loads(reg.read_text()) if reg.exists() else {}
rows = []
for f in work.glob('*.json'):
    if f.name in ['images.json','diameters.json','pending-pages.json']: continue
    obj = json.loads(f.read_text(encoding='utf-8-sig'))
    rows += obj if isinstance(obj, list) else obj['records']

def cache(row):
    url = row.get('imageUrl')
    if not url: return None
    url = urljoin(row['source'], url)
    if urlsplit(url).scheme != 'https': raise ValueError(url)
    p = assets / (hashlib.sha256(url.encode()).hexdigest()[:18]+'.jpg')
    if not p.exists():
        req = urllib.request.Request(url, headers={'User-Agent':'Mozilla/5.0','Accept':'image/*'})
        with urllib.request.urlopen(req, timeout=35) as response: data=response.read()
        with Image.open(io.BytesIO(data)) as img:
            img = ImageOps.exif_transpose(img)
            if min(img.size) < 95: raise ValueError(f'Too small {img.size}')
            img.thumbnail((1100,1100))
            bg = Image.new('RGB', img.size, 'white')
            rgba = img.convert('RGBA')
            bg.paste(rgba, mask=rgba.getchannel('A'))
            bg.save(p, quality=89, optimize=True)
    with Image.open(p) as img: w,h = img.size
    return {'file':p.relative_to(root).as_posix(),'source':url,'width':w,'height':h}

unique = {x.get('imageUrl'):x for x in rows if x.get('imageUrl')}
def fetch(x):
    try: return x.get('imageUrl'),cache(x)
    except Exception as e: print(x['code'],str(e),flush=True); return x.get('imageUrl'),None
with ThreadPoolExecutor(max_workers=6) as pool: result=dict(pool.map(fetch,unique.values()))
for x in rows:
    if item:=result.get(x.get('imageUrl')): images[x['code']]=item
reg.write_text(json.dumps(images,indent=2)+'\n',encoding='utf-8')
print(len(images),'model images for',len(rows),'models')
