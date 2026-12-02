#!/usr/bin/env python3
"""Animations retouchées par niveau (modeles/qualite-animations/<niveau>/<genre>/, listées dans manifeste-<niveau>.json) : chaque
lot doit avoir exactement les mêmes clips que l'original de modeles/<genre>/anims/ (mêmes noms, mêmes durées, même nombre d'images,
mêmes os animés), sinon les repères du jeu (lâcher, appel, contact) ne tombent plus au bon moment.

    python3 scripts/modeles3d/controle_animations.py      # code 1 au premier écart"""
import json, os, struct, sys

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'modeles')
Q = os.path.join(RACINE, 'qualite-animations')


def clips(chemin):
    b = open(chemin, 'rb').read()
    if b[:4] != b'glTF':
        raise ValueError('pas un fichier .glb')
    j = json.loads(b[20:20 + struct.unpack('<I', b[12:16])[0]])
    out = {}
    for a in j.get('animations', []):
        duree = max(j['accessors'][s['input']].get('max', [0])[0] for s in a['samplers'])
        images = max(j['accessors'][s['input']]['count'] for s in a['samplers'])
        pistes = sorted((j['nodes'][c['target']['node']].get('name'), c['target']['path']) for c in a['channels'])
        out[a['name']] = (round(duree, 4), images, pistes)
    return out, [n.get('name') for n in j.get('nodes', [])], len(j.get('meshes', [])) + len(j.get('images', []))


def main():
    ecarts = 0
    for niveau in ('moyen', 'haut'):
        m = os.path.join(Q, f'manifeste-{niveau}.json')
        if not os.path.exists(m):
            print(f'{niveau} : pas de manifeste (le jeu garde les animations d\'origine)')
            continue
        lots, n, poids = json.load(open(m, encoding='utf-8'))['lots'], 0, 0
        for genre, fichiers in lots.items():
            for f in fichiers:
                p, o = os.path.join(Q, niveau, genre, f), os.path.join(RACINE, genre, 'anims', f)
                if not os.path.exists(p) or not os.path.exists(o):
                    print(f'  ÉCART {niveau}/{genre}/{f} : fichier absent (' + ('pack' if not os.path.exists(p) else 'original') + ')')
                    ecarts += 1
                    continue
                poids += os.path.getsize(p)
                (a, na, xa), (b, nb, xb) = clips(p), clips(o)
                if set(a) != set(b) or na != nb or xa != xb:
                    print(f'  ÉCART {niveau}/{genre}/{f} : clips, squelette ou contenu différents de l\'original')
                    ecarts += 1
                for k in a:
                    n += 1
                    if k in b and (abs(a[k][0] - b[k][0]) > 1e-3 or a[k][1] != b[k][1] or a[k][2] != b[k][2]):
                        print(f'  ÉCART {niveau}/{genre}/{f} : clip {k}, durée, images ou os animés différents')
                        ecarts += 1
        for genre in lots:   # un fichier présent mais pas dans le manifeste ne sera jamais chargé
            d = os.path.join(Q, niveau, genre)
            for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
                if f not in lots[genre]:
                    print(f'  ÉCART {niveau}/{genre}/{f} : présent mais absent du manifeste')
                    ecarts += 1
        print(f'{niveau} : {sum(len(v) for v in lots.values())} lots, {n} clips, {poids / 1e6:.1f} Mo')
    print('aucun écart' if not ecarts else f'{ecarts} écart(s)')
    return 1 if ecarts else 0


if __name__ == '__main__':
    sys.exit(main())
