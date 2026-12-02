#!/usr/bin/env python3
"""Lot graphique « COSEC » (2 déc. 2026) : range une livraison extraite dans modeles/packs/moyen/ et modeles/packs/haut/.

    python3 -I scripts/modeles3d/meshy.py <dossier de la livraison extraite>
    python3 scripts/modeles3d/index_packs.py --strict      # ensuite : contrôle et index.json

Ce que fait le script (rien n'est pris tel quel) :
- personnages : le modèle principal de chaque genre, sans ses liens vers les textures (le jeu pose lui-même les matériaux : une
  tenue par équipe) ; tenues et tête copiées ; reliefs et cartes ORM passés de PNG en JPG (5 Mo → 1 Mo pour un relief de 2048),
  ORM ramenée au budget du niveau ;
- salle : celle du dossier eclairage/ (la même, avec un 2e dépliage pour les cartes d'éclairage), ses reliefs PNG réécrits en JPG
  dans le fichier, textures ramenées à 1024 au niveau Moyen ;
- éclairage (cosec/eclairage/) : occlusion en JPG ; carte de lumière et environnement, livrés en EXR (12 Mo sans compression),
  décodés par exr.mjs et écrits en JPG sRGB : lumiere.jpg = valeurs coupées à LUMIERE_MAX puis divisées par LUMIERE_MAX (le jeu
  remultiplie), environnement.jpg tel quel (ses valeurs ne dépassent pas 1) ;
- public (cosec/public/) : tribune et supporters animés du niveau, tels quels ;
- ballon et cage. Le filet n'est jamais remplacé (sa physique dépend de son maillage) ; le niveau Faible ne change pas."""
import array, io, json, os, struct, subprocess, sys, tempfile
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__))
PACKS = os.path.join(ICI, '..', '..', 'modeles', 'packs')
KITS = ['medoc', 'adv', 'gb-medoc', 'gb-adv']
ORM_MAX = {'moyen': 1024, 'haut': 1024}
SALLE_MAX = {'moyen': 1024, 'haut': 2048}
Q = {'moyen': 84, 'haut': 92}   # qualité des JPG refaits : le pack Moyen doit tenir dans 15 Mo
LUMIERE_MAX = 4   # = LUMIERE_MAX de jeux3d.js


def lire(chemin):
    b = open(chemin, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[20 + n + 8:]


def ecrire(chemin, j, vues):
    """vues : le contenu de chaque bufferView, dans l'ordre ; le tampon est refait, aligné sur 4 octets."""
    tampon = bytearray()
    for v, d in zip(j['bufferViews'], vues):
        while len(tampon) % 4:
            tampon.append(0)
        v['byteOffset'], v['byteLength'] = len(tampon), len(d)
        v['buffer'] = 0
        tampon += d
    while len(tampon) % 4:
        tampon.append(0)
    j['buffers'] = [{'byteLength': len(tampon)}]
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with open(chemin, 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, 12 + 8 + len(js) + 8 + len(tampon)))
        f.write(struct.pack('<I', len(js)) + b'JSON' + js)
        f.write(struct.pack('<I', len(tampon)) + b'BIN\0' + bytes(tampon))


def vues_de(j, bin_):
    return [bin_[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]


def jpg(src, dst, cote=None, q=92):
    im = Image.open(src).convert('RGB')
    if cote and im.size[0] > cote:
        im = im.resize((cote, cote), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, 'JPEG', quality=q, subsampling=0, optimize=True)


def copier(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(src, 'rb') as a, open(dst, 'wb') as b:
        b.write(a.read())


def personnage(src, dst):
    """Le modèle sans images : les matériaux gardent leur nom (corps, tete) et leur double face."""
    j, bin_ = lire(src)
    for cle in ('images', 'textures', 'samplers'):
        j.pop(cle, None)
    j['materials'] = [{'name': m['name'], 'doubleSided': bool(m.get('doubleSided')),
                       'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1}} for m in j['materials']]
    ecrire(dst, j, vues_de(j, bin_))


def salle(src, dst, cote, q):
    j, bin_ = lire(src)
    vues = vues_de(j, bin_)
    for im in j.get('images', []):
        i = Image.open(io.BytesIO(vues[im['bufferView']]))
        if im.get('mimeType') == 'image/png' or i.size[0] > cote:
            i = i.convert('RGB')
            if i.size[0] > cote:
                i = i.resize((cote, cote), Image.LANCZOS)
            s = io.BytesIO()
            i.save(s, 'JPEG', quality=q, subsampling=0, optimize=True)
            vues[im['bufferView']] = s.getvalue()
            im['mimeType'] = 'image/jpeg'
    ecrire(dst, j, vues)


def exr(src, dst, maxi, q=90):
    """EXR → JPG sRGB : valeurs coupées à maxi, divisées par maxi, puis courbe sRGB (précision gardée dans les valeurs basses)."""
    with tempfile.TemporaryDirectory() as t:
        f = os.path.join(t, 'i.f32')
        r = json.loads(subprocess.run(['node', os.path.join(ICI, 'exr.mjs'), src, f], check=True, capture_output=True, text=True).stdout)
        a = array.array('f')
        a.frombytes(open(f, 'rb').read())
    def c(v):
        v = min(max(v / maxi, 0), 1)
        return round(255 * (12.92 * v if v <= .0031308 else 1.055 * v ** (1 / 2.4) - .055))
    im = Image.frombytes('RGB', (r['w'], r['h']), bytes(c(v) for v in a))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, 'JPEG', quality=q, subsampling=0, optimize=True)
    print('  ', os.path.basename(src), '→', os.path.basename(dst), r['w'], '×', r['h'], 'maximum', round(r['max'], 2))


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    L = sys.argv[1]
    for n in ('moyen', 'haut'):
        P = os.path.join(PACKS, n)
        for g in ('joueur', 'joueuse'):
            S = os.path.join(L, 'personnages', n, g)
            personnage(os.path.join(S, f'{g}.glb'), os.path.join(P, g, f'{g}.glb'))
            for f in ['tete.jpg'] + [f'corps-{k}.jpg' for k in KITS]:
                copier(os.path.join(S, f), os.path.join(P, g, f))
            jpg(os.path.join(S, 'normale.png'), os.path.join(P, g, 'normale.jpg'), None, Q[n])
            jpg(os.path.join(S, 'tete-normale.png'), os.path.join(P, g, 'tete-normale.jpg'), None, Q[n])
            jpg(os.path.join(S, 'orm.png'), os.path.join(P, g, 'orm.jpg'), ORM_MAX[n], 90)
            jpg(os.path.join(S, 'tete-orm.png'), os.path.join(P, g, 'tete-orm.jpg'), None, 90)
        E = os.path.join(L, 'eclairage')
        salle(os.path.join(E, 'salle-v3-uv2.glb'), os.path.join(P, 'cosec', 'salle.glb'), SALLE_MAX[n], Q[n])
        if n == 'moyen':   # les cartes d'éclairage sont les mêmes aux deux niveaux : rangées une fois, le niveau Haut les prend là
            jpg(os.path.join(E, 'cosec-ao.png'), os.path.join(P, 'cosec', 'eclairage', 'ao.jpg'), None, 86)
            exr(os.path.join(E, 'cosec-lightmap.exr'), os.path.join(P, 'cosec', 'eclairage', 'lumiere.jpg'), LUMIERE_MAX, 86)
            exr(os.path.join(E, 'cosec-environnement.exr'), os.path.join(P, 'cosec', 'eclairage', 'environnement.jpg'), 1, 92)
        U = os.path.join(L, 'public')
        copier(os.path.join(U, f'tribune-{n}.glb'), os.path.join(P, 'cosec', 'public', f'tribune-{n}.glb'))
        for f in sorted(os.listdir(os.path.join(U, 'personnages-livraison', n))):
            if f.endswith(('.glb', '.jpg')):
                copier(os.path.join(U, 'personnages-livraison', n, f), os.path.join(P, 'cosec', 'public', 'personnages-livraison', n, f))
        for a in ('ballon', 'cage'):
            copier(os.path.join(L, 'accessoires', n, f'{a}.glb'), os.path.join(P, 'cosec', f'{a}.glb'))
        print('pack', n, ':', round(sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(P) for f in fs) / 1e6, 1), 'Mo')
    return 0


if __name__ == '__main__':
    sys.exit(main())
