# Contre-verification : essai des gels du poste SERVEUR de Sanwi (lecture seule)

Ne rien modifier. Branche `PRES-/gels-serveur-sanwi-1612`. Aucun code de l'application n'est change : la branche
ajoute un essai de mesure (`src/test/e2e/gels-serveur/`) et un compte rendu
(`docs/notices/ESSAI_GELS_SERVEUR_SANWI_2026-12-16.md`) qui conclut : pas de regression entre l'ancienne version
`d1c9f22f4` et la nouvelle `e4620e54c`.

Donnees brutes (lecture seule) : `D:/projet/p3/wars-gels-serveur-1612/serie1` (serie principale), `serie2`
(variante 2 coeurs, passage 4 derange par d'autres sessions), `serie3` (variante 2 coeurs rejouee poste calme).
Par passage : `pN-version.json` (sonde de la vendeuse : gaps, ops, comptable, phases, pids), `pN-version-systeme.csv`
(releve par processus), `pN-version-pid-java.txt`, `journal.txt`, et `resultat.md` (sortie de l'analyse).

Verifier, en citant fichier et ligne :
1. La sonde de l'essai (`essai-gels-serveur-1612.js`, SONDE_ESSAI) mesure-t-elle vraiment un gel du fil principal
   (intervalle de 10 ms, seuil, page visible) ? Peut-elle manquer un gel ou en inventer un ?
2. La vendeuse suit-elle le vrai chemin de l'ecran (clavier, Entree, quantite, net, encaissement, cloture) ? Les deux
   versions sont-elles jouees exactement de la meme facon ?
3. Le comptable charge-t-il le meme Payara et la meme base comme a Sanwi (liste des ventes de l'annee, reserve a chaque
   frappe, balance de l'annee) ?
4. L'analyse (`analyse-gels-serveur.js`) : phases, premiere minute ecartee, d9, attribution des pids, releves
   aberrants ecartes au-dela de 1 600 %. Recalcule toi-meme depuis les json et csv, sans ecrire de fichier, le nombre
   de gels >= 1 050 ms par version et par phase de la serie 1 et de la serie 3, et compare au compte rendu.
5. La conclusion « pas de regression » est-elle soutenue par les chiffres ? Les explications du gel isole (serie 1,
   passage 3, 20:48:45) et des gels de la serie 2 passage 4 (autres sessions du poste) sont-elles prouvees par le
   releve systeme ?
6. Securite des essais : aucun envoi reel (parametres SMS, mail, campagnes, impression mis a 0 puis rendus), donnees de
   test retirees, aucun secret ni adresse reseau dans les fichiers commites, verrou par passage via avec-verrou.sh.

Pour chaque point : constat, gravite (bloquant / a corriger / mineur), et comment le prouver par un essai. En francais.
Retour a ecrire dans ta reponse (il sera copie dans RETOUR_CODEX.md).
