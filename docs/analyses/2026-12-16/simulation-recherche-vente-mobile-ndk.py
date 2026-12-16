# Reproduit l'absence de produits a la vente mobile (Prestige Vente App 1.2.0) sur la copie ndk, 16/12/2026.
# Entree prod.tsv (tabulations, trie par nom) : id, CIP, nom, EAN13, EAN fabricant, codes grossistes separes par | ; produits actifs.
# Ecran : requete apres une pause de frappe (30 lignes au plus), puis filtre local sur ces seules lignes.
P=[l.rstrip('\n').split('\t') for l in open('prod.tsv',encoding='utf-8')]
print('produits',len(P))
def serveur(q,lim):
    q=q.upper(); r=[]
    for p in P:
        if any(v.upper().startswith(q) for v in [p[0],p[1],p[2],p[3],p[4]]+p[5].split('|')): r.append(p)
    return r[:lim],len(r)
def ecran(saisie,depart,lim):   # 1re requete = `depart` caracteres, puis filtre local « contient »
    s=saisie.strip(); l,t=serveur(s[:depart],lim); l=[p for p in l if not p[2].upper().startswith('RV ')]
    if len(l)==1: return l,t
    return [p for p in l if s.lower() in p[2].lower() or s in p[1]],t
C=['8005362','8467217','8467217D','8066079','8439362']
for c in C:
    p=[x for x in P if x[1]==c][0]
    for txt,s in (('nom',p[2]),('code',c)):
        o=[]
        for d in (3,4,5,len(s.strip())):
            v,t=ecran(s,d,30); o.append(f"{s[:d]!r}({t}) -> {'VU' if p in v else 'ABSENT'}")
        print(c,txt,' | '.join(o))
from collections import Counter
for lim in (30,50):
  for d in (3,4):
    n=sum(p not in ecran(p[2],d,lim)[0] for p in P); k=sum(p not in ecran(p[1],d,lim)[0] for p in P)
    print(f'limite {lim}, 1re requete {d} caracteres : absents par nom {n}, par code {k} sur {len(P)}')
print('texte complet des le depart, limite 30 : absents par nom',sum(p not in ecran(p[2],99,30)[0] for p in P),'par code',sum(p not in ecran(p[1],99,30)[0] for p in P))
