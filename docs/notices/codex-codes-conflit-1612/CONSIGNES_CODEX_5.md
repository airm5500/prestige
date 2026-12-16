# Cinquieme relecture : correction apres `RETOUR_CODEX_4.md` (16/12)

Memes regles que `CONSIGNES_CODEX.md`. WAR du commit `91acf43d9` deploye sur domain8. Diff : `git diff 43d453d0b 91acf43d9`.
Temporaires sous `D:/projet/p3/tmp-codex-1612` uniquement.

Point 1 reconfirme et reproduit (BL 6 CIP-QTE : 35/36 sur le WAR d'avant, 16 unites sur une fiche quelconque).
Correction : `createTOrderDetailViaCsv` trace une ligne sans code et renvoie 0 avant toute recherche ;
`findByCodeCipOrEan` renvoie null pour un code absent. Le cas a cinq colonnes passe par la meme methode.
Point 4 (3 echecs de `test-analyse-codes-inconnus-0112`) : preexistant, identique sur l'integration seule, hors de ce
travail ; signale a la session principale pour un suivi separe.

A verifier : la correction, aucune regression ; rejouer `test-codes-contradictoires-1612.js` (36/36). Rapport court
dans `RETOUR_CODEX_5.md`, avis final favorable ou defavorable a la fusion.
