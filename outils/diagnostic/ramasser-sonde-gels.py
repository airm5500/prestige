#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Ramassage des fichiers de la sonde des gels de tous les postes d'une officine, pour une journee (sonde 2.0, 16/12).

Chaque caisse a son propre Payara : chacun garde son fichier logs/sonde-gels-AAAA-MM-JJ.log, qui survit aux coupures
du reseau entre la caisse et le serveur. L'officine rapporte un dossier (ou un .zip) par poste ; ce script les lit
tous et sort un tableau par poste (nom de poste porte par chaque ligne, jamais l'adresse).

Usage :
    python ramasser-sonde-gels.py <dossier de l'officine> <AAAA-MM-JJ> [--csv sortie.csv] [--json sortie.json]

    <dossier de l'officine>/
        caisse1/            (dossier logs du Payara de caisse1, ou tout dossier qui le contient)
            sonde-gels-2026-12-16.log
        caisse2.zip         (meme chose, compresse)
        serveur/logs/sonde-gels-2026-12-16.log

Colonnes : releves, chargements de page, releves perdus (trous de sequence dans un meme chargement), touches, touches
de plus de 1 s, gels de travail, gels de demarrage, pire gel, causes des gels, veilles, ecarts de page cachee,
touches bloquees (episodes / repetitions), operations lentes, lignes « autre sonde », versions, Payara qui ont recu.
Un releve vu deux fois (meme dossier copie deux fois, dossier et .zip du meme poste) ne compte qu'une fois : il est
reconnu par son onglet, son chargement et sa sequence. Les totaux d'un chargement prennent le plus grand du detail et du
cumul envoye par la sonde : les listes d'un releve sont plafonnees (50 gels, 20 episodes, 100 operations lentes) et un
releve perdu manque au detail, pas au cumul du suivant. Releves perdus : trous de sequence et debut manquant d'un
chargement (un releve perdu en fin de chargement reste invisible). Lecture seule ; rien n'est envoye.
"""
import argparse
import csv
import io
import json
import os
import sys
import zipfile

CAUSES = ["retour Ajax", "grille", "mise en page", "controleur", "hors ExtJS", ""]
# compteurs du cumul envoye par la sonde (cle du cumul = cle du tableau)
CUMULS = ["touches", "gels", "gelsDemarrage", "veilles", "ecartsCaches", "touchesBloquees", "repetitionsBloquees"]
COLONNES = ["poste", "source", "releves", "chargements", "relevesPerdus", "touches", "touchesPlus1s", "gels",
            "gelsDemarrage", "pireGelMs", "causeRetourAjax", "causeGrille", "causeMiseEnPage", "causeControleur",
            "causeHorsExtJS", "causeInconnue", "veilles", "ecartsCaches", "touchesBloquees", "repetitionsBloquees",
            "operationsLentes", "autreSonde", "versions", "recuPar", "premiere", "derniere"]


def fichiers(racine, jour):
    """(dossier du poste, nom, contenu texte) de chaque fichier du jour, dossiers et archives .zip compris."""
    nom = "sonde-gels-" + jour + ".log"
    sortie, vus = [], set()
    for entree in sorted(os.listdir(racine)):
        chemin = os.path.join(racine, entree)
        dossier = os.path.splitext(entree)[0] if entree.lower().endswith(".zip") else entree
        if os.path.isdir(chemin) or entree.lower().endswith(".zip"):
            # seuls les dossiers et archives sont des postes (un tableau .csv ou .json a cote n'en est pas un)
            vus.add(dossier)
        if os.path.isdir(chemin):
            for base, _, noms in os.walk(chemin):
                for n in noms:
                    if n == nom:
                        with io.open(os.path.join(base, n), encoding="utf-8", errors="replace") as f:
                            sortie.append((dossier, os.path.join(base, n), f.read()))
        elif entree.lower().endswith(".zip"):
            with zipfile.ZipFile(chemin) as z:
                for n in z.namelist():
                    if os.path.basename(n) == nom:
                        sortie.append((dossier, entree + "!" + n, z.read(n).decode("utf-8", "replace")))
        elif entree == nom:
            with io.open(chemin, encoding="utf-8", errors="replace") as f:
                sortie.append((".", chemin, f.read()))
    sans = sorted(d for d in vus if d not in {s[0] for s in sortie} and d != ".")
    return sortie, sans


def ramasser(racine, jour):
    trouves, sans = fichiers(racine, jour)
    postes, deja, plafonds = {}, set(), []
    for dossier, chemin, texte in trouves:
        for ligne in texte.splitlines():
            ligne = ligne.strip()
            if not ligne:
                continue
            try:
                o = json.loads(ligne)
            except ValueError:
                continue
            if "plafond" in o and len(o) == 1:
                plafonds.append(dossier)
                continue
            ch = o.get("chargement") or {}
            # meme releve ecrit deux fois (date ou ordre des champs differents) : onglet, chargement et sequence
            ident = (o.get("onglet"), ch.get("id"), o.get("sequence")) if ch.get("id") and o.get("sequence") else ligne
            if ident in deja:
                continue
            deja.add(ident)
            nom = o.get("poste") or ("? " + dossier)
            p = postes.setdefault(nom, {"poste": nom, "sources": set(), "releves": 0, "sequences": {}, "touches": 0,
                                        "touchesPlus1s": 0, "gels": 0, "gelsDemarrage": 0, "pireGelMs": 0,
                                        "causes": {c: 0 for c in CAUSES}, "veilles": 0, "ecartsCaches": 0,
                                        "touchesBloquees": 0, "repetitionsBloquees": 0, "operationsLentes": 0,
                                        "autreSonde": 0, "versions": set(), "recuPar": set(), "dates": [],
                                        "parChargement": {}})
            p["releves"] += 1
            p["sources"].add(o.get("posteSource") or "")
            p["versions"].add(o.get("version") or "avant 2.0")
            p["recuPar"].add(((o.get("serveur") or dossier) + (" " + o["domaine"] if o.get("domaine") else "")).strip())
            if o.get("date"):
                p["dates"].append(o["date"])
            cle = (o.get("onglet") or "", ch.get("id") or "", ch.get("numero") or 0, ch.get("heure") or "")
            p["sequences"].setdefault(cle, []).append(int(o.get("sequence") or 0))
            if o.get("version") and ch.get("id"):
                p["sequencesDepuis1"] = p.get("sequencesDepuis1", set()) | {cle}
            # detail de ce chargement et plus grand cumul recu (le cumul couvre les listes plafonnees et les pertes)
            pc = p["parChargement"].setdefault(cle, {"detail": {k: 0 for k in CUMULS}, "cumul": {k: 0 for k in CUMULS}})
            for k, v in (o.get("cumul") or {}).items():
                if k in CUMULS:
                    try:
                        pc["cumul"][k] = max(pc["cumul"][k], int(v or 0))
                    except (TypeError, ValueError):
                        pass
            d = pc["detail"]
            t = o.get("touches") or {}
            d["touches"] += int(t.get("total") or 0)
            p["touchesPlus1s"] += int(t.get("plus1000") or 0)
            d["repetitionsBloquees"] += int(t.get("bloquees") or 0)
            for g in o.get("gels") or []:
                if int(g.get("dureeMs") or 0) > 30000:
                    # fichier ecrit avant la 2.0 : un « gel » de plus de 30 s est une veille (meme regle que le serveur)
                    d["veilles"] += 1
                    continue
                if g.get("moment") == "demarrage":
                    d["gelsDemarrage"] += 1
                else:
                    d["gels"] += 1
                    p["causes"][g.get("cause") if g.get("cause") in CAUSES else ""] += 1
                p["pireGelMs"] = max(p["pireGelMs"], int(g.get("dureeMs") or 0))
            ec = o.get("ecartes") or {}
            d["veilles"] += int(ec.get("veilles") or 0)
            d["ecartsCaches"] += int(ec.get("caches") or 0)
            d["touchesBloquees"] += len(o.get("bloquees") or [])
            # operations lentes : compte de chaque action (non plafonne), sinon la liste
            par_action = sum(int((x or {}).get("lentes") or 0) for x in (o.get("operations") or {}).values()
                             if isinstance(x, dict))
            p["operationsLentes"] += max(par_action, len(o.get("operationsLentes") or []))
            p["autreSonde"] += 1 if o.get("autreSonde") else 0
    lignes = []
    for nom in sorted(postes):
        p = postes[nom]
        perdus = 0
        for cle, seqs in p["sequences"].items():
            s = sorted(set(x for x in seqs if x > 0))
            if s:
                # sonde 2.0 : chaque chargement commence a 1 ; un debut manquant est une perte
                debut = 1 if cle in p.get("sequencesDepuis1", set()) else s[0]
                perdus += s[-1] - debut + 1 - len(s)
        for k in CUMULS:
            p[k] = sum(max(pc["detail"][k], pc["cumul"][k]) for pc in p["parChargement"].values())
        c = p["causes"]
        # gels venus du cumul seul (detail plafonne ou releve perdu) : cause inconnue
        c[""] += max(0, p["gels"] - sum(c[x] for x in CAUSES))
        lignes.append({
            "poste": nom, "source": ",".join(sorted(x for x in p["sources"] if x)), "releves": p["releves"],
            "chargements": len(p["sequences"]), "relevesPerdus": perdus, "touches": p["touches"],
            "touchesPlus1s": p["touchesPlus1s"], "gels": p["gels"], "gelsDemarrage": p["gelsDemarrage"],
            "pireGelMs": p["pireGelMs"], "causeRetourAjax": c["retour Ajax"], "causeGrille": c["grille"],
            "causeMiseEnPage": c["mise en page"], "causeControleur": c["controleur"], "causeHorsExtJS": c["hors ExtJS"],
            "causeInconnue": c[""], "veilles": p["veilles"], "ecartsCaches": p["ecartsCaches"],
            "touchesBloquees": p["touchesBloquees"], "repetitionsBloquees": p["repetitionsBloquees"],
            "operationsLentes": p["operationsLentes"], "autreSonde": p["autreSonde"],
            "versions": ",".join(sorted(p["versions"])), "recuPar": ",".join(sorted(p["recuPar"])),
            "premiere": min(p["dates"]) if p["dates"] else "", "derniere": max(p["dates"]) if p["dates"] else ""})
    return {"jour": jour, "postes": lignes, "dossiersSansFichier": sans, "plafondAtteint": sorted(set(plafonds))}


def afficher(r, sortie=sys.stdout):
    courtes = ["poste", "releves", "relevesPerdus", "touches", "touchesPlus1s", "gels", "gelsDemarrage", "pireGelMs",
               "veilles", "ecartsCaches", "touchesBloquees", "operationsLentes", "autreSonde", "versions", "recuPar"]
    larg = {c: max([len(c)] + [len(str(l[c])) for l in r["postes"]]) for c in courtes}
    sortie.write("Sonde des gels, " + r["jour"] + " : " + str(len(r["postes"])) + " poste(s)\n")
    sortie.write("  ".join(c.ljust(larg[c]) for c in courtes) + "\n")
    for l in r["postes"]:
        sortie.write("  ".join(str(l[c]).ljust(larg[c]) for c in courtes) + "\n")
    sortie.write("\nCauses des gels de travail (retour Ajax / grille / mise en page / controleur / hors ExtJS / inconnue) :\n")
    for l in r["postes"]:
        sortie.write("  %s : %d / %d / %d / %d / %d / %d\n" % (l["poste"], l["causeRetourAjax"], l["causeGrille"],
                     l["causeMiseEnPage"], l["causeControleur"], l["causeHorsExtJS"], l["causeInconnue"]))
    if r["dossiersSansFichier"]:
        sortie.write("\nDossiers sans fichier pour ce jour : " + ", ".join(r["dossiersSansFichier"]) + "\n")
    if r["plafondAtteint"]:
        sortie.write("Plafond de 20 Mo atteint (fin de journee perdue) : " + ", ".join(r["plafondAtteint"]) + "\n")


def main(argv=None):
    a = argparse.ArgumentParser(description="Tableau par poste des fichiers de la sonde des gels d'une officine.")
    a.add_argument("dossier")
    a.add_argument("jour", help="AAAA-MM-JJ")
    a.add_argument("--csv")
    a.add_argument("--json")
    o = a.parse_args(argv)
    r = ramasser(o.dossier, o.jour)
    afficher(r)
    if o.csv:
        with io.open(o.csv, "w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=COLONNES, delimiter=";")
            w.writeheader()
            for l in r["postes"]:
                w.writerow(l)
    if o.json:
        with io.open(o.json, "w", encoding="utf-8") as f:
            json.dump(r, f, ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
