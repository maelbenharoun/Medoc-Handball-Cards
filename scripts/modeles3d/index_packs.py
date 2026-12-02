#!/usr/bin/env python3
"""Packs graphiques (docs/GRAPHISMES.md) : contrôle les fichiers de modeles/packs/moyen/ et modeles/packs/haut/ et écrit
modeles/packs/index.json (la liste que lit jeux3d.js : un site statique ne peut pas lister un dossier).

    python3 scripts/modeles3d/index_packs.py            # contrôle, rapport, index.json
    python3 scripts/modeles3d/index_packs.py --strict   # un seul écart = échec (code 1), index.json non écrit

Contrôles : seuls les fichiers prévus sont acceptés (jamais d'animation), même squelette et mêmes noms que les modèles de base
(os, maillages, matériaux, objets du sol de la salle), triangles, taille des textures et poids dans le budget du niveau."""
import json, os, struct, sys

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'modeles')
PACKS = os.path.join(RACINE, 'packs')
# budgets par niveau : triangles par fichier, côté maximal des textures (pixels), poids total du pack (Mo)
BUDGETS = {
    'moyen': {'perso': 12000, 'salle': 60000, 'supporters': 80000, 'ballon': 6000, 'cage': 3000,
              'tex': {'corps': 1024, 'tete': 1024, 'normale': 1024, 'orm': 1024}, 'image_glb': 2048, 'poids': 15},
    'haut': {'perso': 30000, 'salle': 150000, 'supporters': 150000, 'ballon': 12000, 'cage': 8000,
             'tex': {'corps': 2048, 'tete': 1024, 'normale': 2048, 'orm': 1024}, 'image_glb': 2048, 'poids': 35},
}
KITS = ['medoc', 'adv', 'gb-medoc', 'gb-adv']
PERMIS = {f'{g}/{f}' for g in ('joueur', 'joueuse') for f in
          [f'{g}.glb', 'tete.jpg', 'normale.png', 'normale.jpg', 'orm.jpg', 'tete-normale.jpg', 'tete-orm.jpg'] + [f'corps-{k}.jpg' for k in KITS]} \
    | {f'cosec/{f}.glb' for f in ('salle', 'supporters', 'cage', 'ballon')}
# éclairage de la salle (cartes sur son 2e dépliage) et public animé (tribune, supporters avec leurs propres animations, leur image)
ECLAIRAGE = {'cosec/eclairage/ao.jpg': 1024, 'cosec/eclairage/lumiere.jpg': 1024, 'cosec/eclairage/environnement.jpg': 512}
PUBLIC = 'cosec/public/'
SOL = ('sol__', 'terrain__', 'surface_zone__', 'lignes__')   # objets de la salle qui reçoivent les ombres


def glb(chemin):
    b = open(chemin, 'rb').read()
    if b[:4] != b'glTF':
        raise ValueError('pas un fichier .glb')
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    tris = 0
    for m in j.get('meshes', []):
        for p in m['primitives']:
            acc = p['indices'] if 'indices' in p else p['attributes']['POSITION']
            tris += j['accessors'][acc]['count'] // 3
    os_ = [j['nodes'][i].get('name') for i in j['skins'][0]['joints']] if j.get('skins') else []
    return {'tris': tris, 'os': os_, 'maillages': [m.get('name') for m in j.get('meshes', [])],
            'materiaux': [m.get('name') for m in j.get('materials', [])], 'noeuds': [x.get('name') or '' for x in j.get('nodes', [])],
            'anims': len(j.get('animations', [])), 'images': len(j.get('images', []))}


def taille_image(chemin):
    b = open(chemin, 'rb').read()
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', b[16:24])
    i = 2
    while i < len(b):
        m, l = b[i + 1], struct.unpack('>H', b[i + 2:i + 4])[0]
        if m in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack('>HH', b[i + 5:i + 9])
            return w, h
        i += 2 + l
    raise ValueError('image illisible')


def controler(niveau):
    dossier, B, fichiers, ecarts, lignes, poids = os.path.join(PACKS, niveau), BUDGETS[niveau], [], [], [], 0
    public = npublic = kpublic = 0
    for racine, _, noms in os.walk(dossier):
        for nom in sorted(noms):
            if nom.startswith('.') or nom.lower().startswith('lisezmoi'):
                continue
            chemin = os.path.join(racine, nom)
            rel = os.path.relpath(chemin, dossier).replace(os.sep, '/')
            ko = os.path.getsize(chemin) / 1024
            poids += ko
            if rel in ECLAIRAGE:
                w, h = taille_image(chemin)
                lignes.append(f'  {rel:32} {w} × {h} (budget {ECLAIRAGE[rel]}), {ko:.0f} Ko')
                if max(w, h) > ECLAIRAGE[rel]:
                    ecarts.append(f'{rel} : {w} × {h}, budget {ECLAIRAGE[rel]} px')
                fichiers.append(rel)
                continue
            if rel.startswith(PUBLIC):
                try:
                    if rel.endswith('.glb'):
                        public += glb(chemin)['tris']
                    elif rel.endswith('.jpg'):
                        w, h = taille_image(chemin)
                        if max(w, h) > B['image_glb']:
                            ecarts.append(f'{rel} : {w} × {h}, budget {B["image_glb"]} px')
                    else:
                        ecarts.append(f'{rel} : fichier non prévu dans le public')
                        continue
                except Exception as e:
                    ecarts.append(f'{rel} : {e}')
                    continue
                npublic += 1
                kpublic += ko
                fichiers.append(rel)
                continue
            if rel not in PERMIS:
                ecarts.append(f'{rel} : fichier non prévu (animations et repères sont communs à tous les niveaux)')
                continue
            base = os.path.join(RACINE, rel)
            try:
                if rel.endswith('.glb'):
                    g = glb(chemin)
                    cle = 'perso' if rel.startswith('joueu') else os.path.basename(rel)[:-4]
                    lignes.append(f'  {rel:32} {g["tris"]:>7} triangles (budget {B[cle]}), {ko:.0f} Ko')
                    if g['tris'] > B[cle]:
                        ecarts.append(f'{rel} : {g["tris"]} triangles, budget {B[cle]}')
                    if g['anims']:
                        ecarts.append(f'{rel} : contient {g["anims"]} animation(s), à retirer')
                    if os.path.exists(base):
                        r = glb(base)
                        if cle == 'perso':
                            if g['os'] != r['os']:
                                ecarts.append(f'{rel} : squelette différent du modèle de base (mêmes 24 os, mêmes noms, même ordre)')
                            if sorted(set(g['materiaux'])) != sorted(set(r['materiaux'])):
                                ecarts.append(f'{rel} : matériaux {g["materiaux"]}, attendus {r["materiaux"]}')
                        if cle == 'salle' and not all(any(n.startswith(p) for n in g['noeuds'] + g['maillages']) for p in SOL):
                            ecarts.append(f'{rel} : il manque des objets du sol (noms commençant par {", ".join(SOL)})')
                else:
                    w, h = taille_image(chemin)
                    cle = os.path.basename(rel).split('.')[0].split('-')[0]
                    lignes.append(f'  {rel:32} {w} × {h} (budget {B["tex"][cle]}), {ko:.0f} Ko')
                    if max(w, h) > B['tex'][cle]:
                        ecarts.append(f'{rel} : {w} × {h}, budget {B["tex"][cle]} px')
                    if w != h or (w & (w - 1) and w != 768):   # 768 accepté (têtes du lot COSEC) : WebGL 2 n'exige plus une puissance de 2
                        ecarts.append(f'{rel} : {w} × {h}, il faut un carré d\'une puissance de 2 (512, 1024, 2048)')
            except Exception as e:   # fichier abîmé
                ecarts.append(f'{rel} : {e}')
                continue
            fichiers.append(rel)
    if npublic:
        lignes.append(f'  {PUBLIC + "…":32} {npublic} fichiers, {public} triangles (un exemplaire de chaque ; budget {B["supporters"]}), {kpublic:.0f} Ko')
        if public > B['supporters']:
            ecarts.append(f'{PUBLIC} : {public} triangles, budget {B["supporters"]}')
    if poids / 1024 > B['poids']:
        ecarts.append(f'pack {niveau} : {poids / 1024:.1f} Mo, budget {B["poids"]} Mo')
    return fichiers, ecarts, lignes, poids / 1024


def main():
    strict, index, tous = '--strict' in sys.argv, {}, []
    for niveau in BUDGETS:
        fichiers, ecarts, lignes, mo = controler(niveau)
        index[niveau] = sorted(fichiers)
        print(f'Pack {niveau} : {len(fichiers)} fichier(s), {mo:.1f} Mo')
        print('\n'.join(lignes) if lignes else '  (vide : le jeu prend les modèles du niveau du dessous)')
        for e in ecarts:
            print('  ÉCART :', e)
        tous += ecarts
    if strict and tous:
        print(f'\n{len(tous)} écart(s) : index.json non écrit')
        return 1
    with open(os.path.join(PACKS, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(index, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('\nmodeles/packs/index.json écrit' + (f' ({len(tous)} écart(s) à corriger)' if tous else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
