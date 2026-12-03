"""Lecture des journaux Payara (format ODL) : un enregistrement par entree (heure, niveau, source, fil, message).

Usage : python -I lire_journaux_payara.py <dossier contenant server.log*> resume [n] | heures <motif> | voir <motif> [n]
"""
import re, sys, glob, os, collections

ENTETE = re.compile(r'^\[(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+)[+-]\d{4}\] \[[^\]]*\] \[([^\]]*)\] \[[^\]]*\] \[([^\]]*)\] \[tid: _ThreadID=\d+ _ThreadName=([^\]]*)\].*?\[\[\s*$')


def lire(chemin):
    rec = None
    with open(chemin, encoding='utf-8', errors='replace') as f:
        for ligne in f:
            m = ENTETE.match(ligne.rstrip('\r\n'))
            if m:
                if rec:
                    yield rec
                rec = {'t': m.group(1), 'niv': m.group(2), 'src': m.group(3), 'fil': m.group(4), 'msg': []}
            elif rec is not None:
                rec['msg'].append(ligne.rstrip('\r\n'))
    if rec:
        yield rec


def cle(rec):
    texte = ' '.join(l.strip() for l in rec['msg'] if l.strip())[:140]
    texte = re.sub(r'\d+', 'N', texte)
    return rec['niv'][:5] + ' | ' + rec['src'].split('.')[-1] + ' | ' + texte[:110]


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    dossier = sys.argv[1]
    mode = sys.argv[2] if len(sys.argv) > 2 else 'resume'
    fichiers = sorted(glob.glob(os.path.join(dossier, 'server.log*')), key=lambda p: (p.endswith('server.log'), p))
    recs = [r for p in fichiers for r in lire(p)]
    recs.sort(key=lambda r: r['t'])
    if mode == 'resume':
        print('enregistrements', len(recs), recs[0]['t'] if recs else '', '->', recs[-1]['t'] if recs else '')
        for k, n in collections.Counter(cle(r) for r in recs).most_common(int(sys.argv[3]) if len(sys.argv) > 3 else 25):
            print(f'{n:7d}  {k}')
    elif mode == 'heures':
        motif = re.compile(sys.argv[3])
        par = collections.Counter(r['t'][:13] for r in recs if motif.search(cle(r)))
        tot = collections.Counter(r['t'][:13] for r in recs)
        for h in sorted(tot):
            print(h, f'{par[h]:6d} / {tot[h]:6d}')
    elif mode == 'voir':
        motif = re.compile(sys.argv[3])
        n = int(sys.argv[4]) if len(sys.argv) > 4 else 5
        for r in recs:
            if motif.search(cle(r)) and n > 0:
                n -= 1
                print(r['t'], r['niv'], r['src'], r['fil'])
                print('\n'.join(r['msg'][:25]))
                print('---')
