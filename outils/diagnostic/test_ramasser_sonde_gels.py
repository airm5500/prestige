#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Test du ramassage des fichiers de la sonde des gels (retours de Codex du 16/12, points 13 a 16).

Fichiers construits en memoire dans un dossier temporaire, aucune donnee reelle :
  - un tableau .csv ou .json pose a cote des dossiers n'est pas un « dossier sans fichier » ;
  - le meme releve dans le dossier et dans le .zip d'un poste, avec une date differente, compte une fois ;
  - listes plafonnees (20 episodes sur 25, 100 operations lentes sur 120) : les totaux viennent du cumul et des
    comptes par action ; les gels connus du cumul seul vont en cause inconnue ;
  - un chargement dont le premier releve manque : une perte.

Usage : python outils/diagnostic/test_ramasser_sonde_gels.py [chemin du script a tester]
"""
import importlib.util
import json
import os
import shutil
import sys
import tempfile
import unittest
import zipfile

ICI = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.environ.get("RAMASSAGE") or os.path.join(ICI, "ramasser-sonde-gels.py")
JOUR = "2026-12-16"
NOM = "sonde-gels-" + JOUR + ".log"


def charger(chemin):
    spec = importlib.util.spec_from_file_location("ramassage", chemin)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


R = charger(SCRIPT)


def releve(poste, sequence, charge="mxq0abcd", date=JOUR + "T10:00:00", **autres):
    o = {"date": date, "poste": poste, "posteSource": "saisi", "version": "2.0", "onglet": "ong1", "sequence": sequence,
         "chargement": {"id": charge, "numero": 1, "heure": "09:00:00"}, "serveur": poste, "domaine": "domain1",
         "touches": {"total": 10, "plus1000": 0, "bloquees": 0}, "gels": [], "ecartes": {"caches": 0, "veilles": 0},
         "bloquees": [], "operationsLentes": [], "operations": {},
         "cumul": {"touches": 10 * sequence, "gels": 0, "gelsDemarrage": 0, "veilles": 0, "ecartsCaches": 0,
                   "touchesBloquees": 0, "repetitionsBloquees": 0, "envois": sequence}}
    o.update(autres)
    return o


def ecrire(chemin, lignes):
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with open(chemin, "w", encoding="utf-8") as f:
        for l in lignes:
            f.write(json.dumps(l, ensure_ascii=False) + "\n")


class RamassageTest(unittest.TestCase):

    def setUp(self):
        self.d = tempfile.mkdtemp(prefix="ramassage-", dir=os.environ.get("TMPDIR"))

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def poste(self, r, nom):
        return [p for p in r["postes"] if p["poste"] == nom][0]

    def test_tableau_a_cote_n_est_pas_un_poste(self):
        ecrire(os.path.join(self.d, "caisse1", NOM), [releve("CAISSE1", 1)])
        os.makedirs(os.path.join(self.d, "caisse2"))
        for n in ("r.csv", "r.json", "notes.txt"):
            open(os.path.join(self.d, n), "w").close()
        r = R.ramasser(self.d, JOUR)
        self.assertEqual(["caisse2"], r["dossiersSansFichier"])

    def test_meme_releve_dans_le_dossier_et_le_zip_compte_une_fois(self):
        ecrire(os.path.join(self.d, "caisse1", NOM), [releve("CAISSE1", 1), releve("CAISSE1", 2)])
        autre = os.path.join(self.d, "copie", NOM)
        ecrire(autre, [releve("CAISSE1", 2, date=JOUR + "T10:00:01"), releve("CAISSE1", 3)])
        with zipfile.ZipFile(os.path.join(self.d, "caisse1-bis.zip"), "w") as z:
            z.write(autre, "logs/" + NOM)
        shutil.rmtree(os.path.dirname(autre))
        p = self.poste(R.ramasser(self.d, JOUR), "CAISSE1")
        self.assertEqual(3, p["releves"])
        self.assertEqual(30, p["touches"])
        self.assertEqual(0, p["relevesPerdus"])

    def test_listes_plafonnees_totaux_du_cumul(self):
        ep = [{"heure": "10:00:00", "repetitions": 30, "frappes": 45}] * 20
        ol = [{"heure": "10:00:00", "action": "ajout", "totalMs": 1500}] * 100
        gels = [{"heure": "10:00:00", "dureeMs": 1500, "moment": "travail", "cause": "grille"}] * 50
        o = releve("CAISSE2", 1, bloquees=ep, operationsLentes=ol, gels=gels,
                   operations={"ajout": {"n": 300, "lentes": 90}, "validation": {"n": 40, "lentes": 30}})
        o["touches"]["bloquees"] = 750
        o["cumul"].update({"touchesBloquees": 25, "repetitionsBloquees": 750, "gels": 60})
        ecrire(os.path.join(self.d, "caisse2", NOM), [o])
        p = self.poste(R.ramasser(self.d, JOUR), "CAISSE2")
        self.assertEqual(25, p["touchesBloquees"])
        self.assertEqual(750, p["repetitionsBloquees"])
        self.assertEqual(120, p["operationsLentes"])
        self.assertEqual(60, p["gels"])
        self.assertEqual(50, p["causeGrille"])
        self.assertEqual(10, p["causeInconnue"])

    def test_releve_perdu_au_debut_et_au_milieu(self):
        ecrire(os.path.join(self.d, "caisse3", NOM), [releve("CAISSE3", 2), releve("CAISSE3", 3), releve("CAISSE3", 5)])
        p = self.poste(R.ramasser(self.d, JOUR), "CAISSE3")
        self.assertEqual(2, p["relevesPerdus"])
        # releve perdu : le cumul du suivant garde ses touches
        self.assertEqual(50, p["touches"])

    def test_ancien_fichier_sans_cumul_ni_chargement(self):
        vieux = {"date": JOUR + "T08:00:00", "poste": "RM", "sequence": 4, "touches": {"total": 7, "plus1000": 1},
                 "gels": [{"dureeMs": 40000}, {"dureeMs": 1200}]}
        ecrire(os.path.join(self.d, "rm", NOM), [vieux, dict(vieux, sequence=5)])
        p = self.poste(R.ramasser(self.d, JOUR), "RM")
        self.assertEqual(2, p["releves"])
        self.assertEqual(0, p["relevesPerdus"])
        self.assertEqual(14, p["touches"])
        self.assertEqual(2, p["veilles"])
        self.assertEqual(2, p["gels"])
        self.assertEqual("avant 2.0", p["versions"])


if __name__ == "__main__":
    if len(sys.argv) > 1:
        R = charger(sys.argv.pop(1))
    unittest.main()
