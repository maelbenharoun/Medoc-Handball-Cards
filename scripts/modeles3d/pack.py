#!/usr/bin/env python3
"""Prépare pour le jeu les personnages fournis par Maël (pack « joueurs handball web », 30 nov. 2026).

    python3 scripts/modeles3d/pack.py <dossier du pack « joueurs » décompressé> [<dossier cosec/ du pack « COSEC »> [<dossier animations/ des gestes>]]

Écrit modeles/joueur/ et modeles/joueuse/ :
- <genre>.glb : le personnage sans ses références d'images (le jeu charge les tenues lui-même, une par tenue) ni son clip d'une image ;
- corps-medoc.jpg (blanc), corps-adv.jpg (noir), corps-gb-medoc.jpg (bordeaux) : textures sans numéro du pack, telles quelles ;
- corps-gb-adv.jpg : gardien adverse, la tenue bordeaux passée au vert (seuls les pixels bordeaux changent de teinte) ;
- tete.jpg, normale.png ;
- anims/ : tous les fichiers d'animations du pack, et index-clips.json (repères : durées, images du lâcher du ballon…).
Avec le dossier du COSEC : modeles/cosec/ (salle.glb, supporters.glb, cage.glb, filet.glb, ballon.glb et physique-filet.js,
le module physique-filet.mjs du pack, inchangé : seule l'extension change, pour être servi comme un script partout) ; la salle est
la dernière version livrée (salle-v3.glb si elle est là : matériaux rééquilibrés, pointillés des 9 m coupés aux touches, lumières).
Avec le dossier animations/ du 2e envoi (30 nov. 2026) : les 19 gestes droitiers des combos (gestes-droitiers/) et les 8 débordements
(debordements/), copiés dans anims/ et ajoutés à index-clips.json avec leurs repères.
"""
import colorsys, json, shutil, struct, sys
from pathlib import Path
from PIL import Image

PACK = Path(sys.argv[1]); SORTIE = Path(__file__).resolve().parents[2] / 'modeles'

def alleger(src, dst):
    d = src.read_bytes(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); reste = d[20 + n:]
    for k in ('images', 'textures', 'samplers', 'animations'): j.pop(k, None)
    for m in j.get('materials', []):
        m.get('pbrMetallicRoughness', {}).pop('baseColorTexture', None); m.pop('normalTexture', None)
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
    dst.write_bytes(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(t) + len(reste)) + struct.pack('<I4s', len(t), b'JSON') + t + reste)

def en_vert(src, dst):
    im = Image.open(src).convert('RGB'); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b = px[x, y]; h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if s > .22 and (h > .86 or h < .02):   # bordeaux et rose du maillot (la peau est orangée : teinte 0,03 à 0,09)
                px[x, y] = tuple(round(c * 255) for c in colorsys.hsv_to_rgb(.40, s, v))
    im.save(dst, quality=88)

for g in ('joueur', 'joueuse'):
    s = PACK / 'personnages' / g; d = SORTIE / g; (d / 'anims').mkdir(parents=True, exist_ok=True)
    alleger(s / f'{g}.glb', d / f'{g}.glb')
    for f in ('corps-medoc.jpg', 'corps-adv.jpg', 'corps-gb-medoc.jpg', 'tete.jpg', 'normale.png'): shutil.copyfile(s / f, d / f)
    en_vert(s / 'corps-gb-medoc.jpg', d / 'corps-gb-adv.jpg')
    for f in sorted((PACK / 'animations' / g).rglob('*')):
        if f.suffix in ('.glb', '.json'): shutil.copyfile(f, d / 'anims' / f.name)
    print(g, sorted(p.name for p in d.iterdir()), len(list((d / 'anims').iterdir())), 'fichiers d\'animation')
# l'index : chemins ramenés à ceux du jeu
idx = json.loads((PACK / 'index-clips.json').read_text())
for g, clips in idx['characters'].items():
    for c in clips.values(): c['glb'] = c['glb'].rsplit('/', 1)[1]
(SORTIE / 'index-clips.json').write_text(json.dumps(idx, ensure_ascii=False, separators=(',', ':')))

if len(sys.argv) > 2:
    c = Path(sys.argv[2]); d = SORTIE / 'cosec'; d.mkdir(exist_ok=True)
    for f in ('supporters.glb', 'cage.glb', 'filet.glb', 'ballon.glb'): shutil.copyfile(c / f, d / f)
    shutil.copyfile(next(c / f for f in ('salle-v3.glb', 'salle-v2.glb', 'salle.glb') if (c / f).exists()), d / 'salle.glb')
    shutil.copyfile(c / 'physique-filet.mjs', d / 'physique-filet.js')
    print('cosec', sorted(p.name for p in d.iterdir()))

if len(sys.argv) > 3:
    a = Path(sys.argv[3]); idx = json.loads((SORTIE / 'index-clips.json').read_text())
    gestes = json.loads((a / 'gestes-droitiers' / 'index-clips.json').read_text())
    for g in ('joueur', 'joueuse'):
        d = SORTIE / g / 'anims'
        for f in sorted((a / 'gestes-droitiers' / g).glob('*.glb')): shutil.copyfile(f, d / f.name)
        for e in gestes['characters'][g].values():
            idx['characters'][g][e['clip']] = {'glb': e['glb'].rsplit('/', 1)[1], 'lastFrame': e['lastFrame'], 'loop': e.get('loop', False), **e.get('repereImages', {})}
        shutil.copyfile(a / 'debordements' / f'{g}-debordements.glb', d / f'{g}-debordements.glb')
        for nom, e in json.loads((a / 'debordements' / f'{g}-debordements.json').read_text())['clips'].items():
            idx['characters'][g][nom] = {'glb': f'{g}-debordements.glb', 'lastFrame': e['durationFrames'], 'loop': False}
    (SORTIE / 'index-clips.json').write_text(json.dumps(idx, ensure_ascii=False, separators=(',', ':')))
    print('gestes', len(idx['characters']['joueur']), 'clips dans l\'index')
