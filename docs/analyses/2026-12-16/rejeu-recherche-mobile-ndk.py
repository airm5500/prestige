# Rejeu des recherches de vente du mobile sur la copie ndk (16/12/2026). Serveur : version 5.9.7, envois bloques.
# Usage : PRESTIGE_UTILISATEUR=<lg_USER_ID d'essai> python -I -X utf8 rejeu-recherche-mobile-ndk.py
import os
import json,urllib.request,urllib.parse,collections
H={'X-User-Info':json.dumps({'id':os.environ['PRESTIGE_UTILISATEUR']}),'X-Token-Exp':'2027-12-31T00:00:00Z','X-client':'mobile'}
B='http://localhost:11090/prestige/api/'
def g(p,**q):
    r=urllib.request.Request(B+p+'?'+urllib.parse.urlencode(q),headers=H)
    try:
        t=urllib.request.urlopen(r,timeout=120).read().decode('utf-8'); return json.loads(t)
    except urllib.error.HTTPError as e: return {'http':e.code,'txt':e.read()[:150].decode('utf-8','replace')}
C=['8005362','8467217','8066079','8439362','8467217D']
for base in ['v1/vente','v2/vente']:
    for q in C+['T-FER','t-fer sp','PARAMED','paramed','ARTRIM','artrim gh','CLARITH','clarithromycin gh']:
        r=g(base+'/search',query=q,start=0,limit=20)
        print(base,repr(q),r.get('total',r),[d['intCIP'] for d in r.get('data',[])])
print('--- sans limit / sans start'); 
for kw in [dict(query='T-FER'),dict(query='T-FER',limit=10),dict(query='T-FER',start=0,limit=0),dict(query='T-FER',start=1,limit=10),dict(query='PARAMED',start=0,limit=3),dict(query='ARTRIM',start=0,limit=5)]:
    r=g('v1/vente/search',**kw); print(kw,r.get('total',r),[d['intCIP'] for d in r.get('data',[])])
print('--- catalogue complet')
for q in ['%','']:
  for L in [50,500,9999]:
    s=0;v=[]
    while True:
        r=g('v1/vente/search',query=q,start=s,limit=L); d=r.get('data',[]); v+=d; s+=L
        if not d or s>=r['total']: break
    ids=collections.Counter(x['lgFAMILLEID'] for x in v); cips={x['intCIP'] for x in v}
    print(repr(q),L,'recus',len(v),'distincts',len(ids),'total',r['total'],'absents',[c for c in C if c not in cips])
print('--- fiche envoyee: manquants et voisins')
for x in v:
    if x['intCIP'] in C+['8402123','8085214','8444682','8444676']: print(json.dumps(x,ensure_ascii=False,sort_keys=True))
