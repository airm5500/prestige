# Quatrieme relecture : correction apres `RETOUR_CODEX_3.md` (16/12)

Memes regles que `CONSIGNES_CODEX.md`. WAR du commit `43d453d0b` deploye sur domain8. Diff : `git diff fd06e8920 43d453d0b`.
Fichiers temporaires uniquement sous `D:/projet/p3/tmp-codex-1612` (C: presque plein), supprimes a la fin.

Point 1 (code blanc) reconfirme et reproduit (test BL 5 : 34/35 sur fd06e8920). Correction : `LignesCommandeImport.choixLien`
renvoie null pour un code absent ou blanc (ligne hors commande ordinaire, aucune proposition) ; `choisirLigneAVerifier`
refuse une trace sans code ou une commande sans grossiste. Point 4 (JSON sans traceId) : la fonction n'a jamais ete
livree (branche non fusionnee), aucun dossier ancien n'existe ; non traite.

A verifier : la correction et ses effets sur les autres modeles d'import (`choixLien` sert aussi a la reconnaissance,
ligne 535), rejouer `test-codes-contradictoires-1612.js` (35/35) et `test-analyse-codes-inconnus-0112.js` (14/17, les
3 echecs existent sur l'integration seule). Avis final : favorable ou defavorable a la fusion, dans `RETOUR_CODEX_4.md`.
