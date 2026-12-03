"""Diagnostic par couche d'une officine : assemble journaux, base et rapports de postes en un compte rendu.

Entrees (toutes facultatives, au moins une) :
  --postes  DOSSIER   un sous-dossier par poste (Doc_serveur, Log_Caisse2...), tels que transmis par l'officine :
                      server.log* de Payara et prestige/support/logs/AAAA/MM/event-*.log
  --base    NOM       base MariaDB restauree sur ce poste (lecture seule), avec --client-mariadb pour s'y connecter
  --jour    AAAA-MM-JJ
  --rapports DOSSIER  fichiers diagnostic-<POSTE>-*.txt produits par collecter-poste.ps1

Sortie : compte rendu Markdown sur la sortie standard. Aucune valeur de mot de passe n'est lue ni ecrite.

Exemple :
  python -I diagnostiquer.py --postes D:/incident/pontmain --base pontmain --jour 2026-12-03 \
      --client-mariadb "mariadb --defaults-extra-file=C:/Users/moi/.mariadb.cnf"
"""
import argparse
import collections
import glob
import os
import re
import shlex
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lire_journaux_payara as odl  # noqa: E402

# Couche designee par un message de journal Payara : (motif, couche, libelle)
SIGNATURES = [
    (r'Communications link failure|Unable to acquire JDBC|Connection could not be allocated|XAResource\.start',
     'RESEAU / MARIADB', 'connexion a la base impossible'),
    (r'Deadlock found', 'MARIADB', 'interblocage'),
    (r'Lock wait timeout', 'MARIADB', 'attente de verrou depassee'),
    (r'OutOfMemoryError|GC overhead', 'PAYARA', 'memoire Java epuisee'),
    (r'Too many connections|Host .* is blocked', 'MARIADB', 'connexions refusees par MariaDB'),
    (r'TLS handshake header detected|Unknown protocol', 'RESEAU (EXPOSITION)', 'connexion venue d\'Internet sur Hazelcast'),
]


def journaux(dossier, jour):
    """Comptage par heure et par couche des messages reconnus dans les server.log d'un poste."""
    fichiers = glob.glob(os.path.join(dossier, 'server.log*'))
    par = collections.Counter()
    for p in fichiers:
        for r in odl.lire(p):
            if jour and not r['t'].startswith(jour):
                continue
            texte = ' '.join(r['msg'][:6])
            for motif, couche, libelle in SIGNATURES:
                if re.search(motif, texte):
                    par[(r['t'][:13], couche, libelle)] += 1
                    break
    return par


def arrets(dossier, jour):
    """Arrets et alertes du watchdog (event-SERVEUR-*.log) du jour."""
    l = []
    for p in sorted(glob.glob(os.path.join(dossier, 'prestige', 'support', 'logs', '*', '*', 'event-SERVEUR-*.log'))):
        with open(p, encoding='utf-8', errors='replace') as f:
            tete = f.read(1500)
        d = re.search(r'^Date : (.*)$', tete, re.M)
        m = re.search(r'^Message : (.*)$', tete, re.M)
        if d and m and (not jour or d.group(1).startswith(jour)):
            l.append((d.group(1).strip(), m.group(1).strip()[:160]))
    return sorted(l)


def requete(client, base, jour, fichier):
    sql = "SET @jour='%s';\n" % jour + open(os.path.join(os.path.dirname(os.path.abspath(__file__)), fichier),
                                             encoding='utf-8').read()
    r = subprocess.run(shlex.split(client, posix=False) + [base, '-t'], input=sql, capture_output=True, text=True,
                       encoding='utf-8', errors='replace')
    if r.returncode == 0:
        return r.stdout
    if 'Unknown column' in r.stderr:
        return '(mesure absente de cette base : la migration V8.0.9 du releve de trajet n\'y est pas encore installee)'
    return '(indisponible : ' + r.stderr.strip()[:200] + ')'


def rapports(dossier):
    l = []
    for p in sorted(glob.glob(os.path.join(dossier, 'diagnostic-*.txt'))):
        with open(p, encoding='utf-8-sig', errors='replace') as f:
            lignes = f.read().splitlines()
        tete = lignes[0] if lignes else os.path.basename(p)
        marquees = [x.strip() for x in lignes if re.search(r'\[(ANOMALIE|A VERIFIER|INDISPONIBLE)\]|^Ping |^Connexion TCP', x)]
        l.append((tete, marquees))
    return l


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('--postes')
    a.add_argument('--base')
    a.add_argument('--jour', default='')
    a.add_argument('--rapports')
    a.add_argument('--client-mariadb', default='mariadb')
    o = a.parse_args()
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    print('# Diagnostic par couche' + (' du ' + o.jour if o.jour else ''))
    if o.postes:
        for d in sorted(x for x in glob.glob(os.path.join(o.postes, '*')) if os.path.isdir(x)):
            poste = os.path.basename(d)
            print('\n## Poste %s : journaux\n' % poste)
            c = journaux(d, o.jour)
            if c:
                print('| Heure | Couche | Signe | Nombre |\n|---|---|---|---:|')
                for (h, couche, lib), n in sorted(c.items()):
                    print('| %s | %s | %s | %d |' % (h.replace('T', ' ') + 'h', couche, lib, n))
            else:
                print('Aucun message reconnu.')
            ar = arrets(d, o.jour)
            if ar:
                print('\nArrets et alertes du watchdog :\n')
                for t, m in ar:
                    print('- %s : %s' % (t, m))
    if o.base:
        jour = o.jour or __import__('datetime').date.today().isoformat()
        print('\n## Base : temps vus par le navigateur, poste par poste\n\n```')
        print(requete(o.client_mariadb, o.base, jour, 'comparer-postes-rum.sql').rstrip())
        print('```\n\n## Base : trajet vers MariaDB (releve de chaque poste)\n\n```')
        print(requete(o.client_mariadb, o.base, jour, 'trajet-base-par-poste.sql').rstrip())
        print('```')
    if o.rapports:
        print('\n## Postes : systeme, antivirus, reseau (collecter-poste.ps1)\n')
        for tete, lignes in rapports(o.rapports):
            print('### ' + tete + '\n')
            for x in lignes or ['Aucune anomalie.']:
                print('- ' + x)
            print()


if __name__ == '__main__':
    main()
