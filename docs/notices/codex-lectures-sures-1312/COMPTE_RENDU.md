# Lectures SQL sures des tests e2e : compte rendu (13/12)

Branche `PRES-/lectures-sures-e2e-1312`, partie de `integration/recette-2026-10-29` (e20faf362).

## Defaut et preuve

Le client `mariadb` 10.6.18 du poste rend parfois une sortie vide avec le code 0. `outils/test-lecture-sure.js`
martele les lectures : avant correctif, **3 lectures vides sur 3 000** (2 par `A.q`, 1 par appel direct a
`execFileSync`) ; apres correctif, **0 ecart sur 3 000**, 4 sorties vides rattrapees par rejeu.

## Correctif

- `outils/lecture-sure.js` : une lecture pure (SELECT, WITH, SHOW, DESC, EXPLAIN, SET / USE de session) finit par
  `SELECT '#FIN-LECTURE-<aleatoire>#'` ; sans ce temoin, la lecture est rejouee (8 essais) puis une erreur explicite
  remonte. Ecritures, lots mixtes et requetes a effet de bord jamais rejoues ni modifies.
- Posee par `outils/poste.js`, par le validateur, et prechargee (`--require outils/lecture-sure-precharge.js`) dans
  chaque test du validateur, avec les adaptations Windows (`outils/adaptations-windows.js`, sorties de `poste.js`).
- `audits/commun.js` : `produit()` refuse un etat d'origine illisible sans rien ecrire ; `nettoyer()` tente chaque
  remise malgre un echec, dans l'ordre inverse des modifications, compte les echecs et fait echouer son controle final
  s'il y en a eu.
- `lenteurs-2911/commun.js`, `outils/journal-saisie.js` : `execFileSync` pris apres `outils/poste.js`.

## Contre-verification Codex (RETOUR_CODEX.md) et reconfirmation

| Point Codex | Reconfirmation | Test rouge puis vert | Suite |
| --- | --- | --- | --- |
| 1. Classification : `/*M! */`, `GET_LOCK`, `SET GLOBAL`, `INTO/**/OUTFILE`, `NEXT VALUE FOR` pris pour des lectures (elevee, introduit) | Confirme (code relu). Aucun test actuel n'envoie ces requetes, mais un rejeu serait faux. | `test-lecture-sure-simulee.js`, « Reconnaissance des lectures » : rouge (10 cas), vert | Corrige : effets de bord cherches dans le code seul (chaines et commentaires retires), commentaire executable refuse, INTO, verrous, GLOBAL / PERSIST refuses |
| 1. « SOURCE » ou `\G` dans une chaine excluait une lecture (faible) | Confirme | meme test : rouge, vert | Corrige par le meme changement |
| 1. SELECT appelant une fonction stockee qui ecrit | Confirme, non detectable par le texte | — | Limite ecrite dans le code ; aucun test ne le fait |
| 2. Donnee egale a `#FIN-LECTURE#` retiree avec `-N` (moyenne, introduit) | Confirme | `test-lecture-sure-simulee.js` (2 cas) et `test-lecture-sure.js` (base reelle) : rouge, vert | Corrige : temoin aleatoire propre a chaque appel |
| 2. Entree standard binaire non UTF-8 recodee (faible) | Confirme ; aucun test n'envoie de requete non UTF-8 | — | Non corrige (aucun cas reel) |
| 3. Reference prise tot + prechargement : sans les adaptations Windows (moyenne, introduit) | Confirme : `SELECT 'é'` par -e arrivait faux | sonde : `�` avant, `é` apres | Corrige : adaptations posees aussi par le prechargement, meme ordre que `poste.js` |
| 3. Faux client pose apres le prechargement : parade desactivee | Confirme, sans effet sur les tests actuels (`test-relance-sql` 3/3 avec et sans prechargement) | — | Non corrige |
| 4. `produit()` refuse un etat illisible | Confirme (amelioration) | `test-nettoyage-robuste.js` | — |
| 4. Faux PASS du nettoyage quand une remise (parametre, caisse, ventes) echoue (elevee) | Confirme | `test-nettoyage-robuste.js` scenario 3 : rouge, vert | Corrige : echecs comptes (et code du lot), controle final en echec |
| 4. Produit ou parametre modifie deux fois remis a l'etat intermediaire (moyenne, anterieur) | Confirme | `test-nettoyage-robuste.js` scenario 4 : rouge (7 au lieu de 94), vert | Corrige : remise dans l'ordre inverse |
| 4. Compteur de lots et prix non valides (faible, anterieur) | Confirme ; ne servent pas a la remise | — | Non corrige |
| 5. Appels sans parade : `execFile` / `spawn` / `spawnSync` de `perf/`, `reappro/`, `connexion/`... ; tests prenant `execFileSync` tot et lances hors validateur | Confirme | — | Hors perimetre de cette tache : suite proposee |

Les journaux des campagnes du validateur du 10 au 13/12 ne contiennent aucune ligne « (nettoyage) » d'erreur : compter
les echecs du nettoyage ne rougit pas les tests en temps normal.

## Tests rejoues apres corrections

- `outils/test-lecture-sure-simulee.js` : 14/14 ;
- `outils/test-relance-sql.js` : 3/3, avec et sans prechargement ;
- `outils/test-nettoyage-robuste.js` : 6/6 (les deux « FAIL Jeu d'essai retiré » affiches sont voulus) ;
- `outils/test-lecture-sure.js` : voir le commit ;
- validateur complet : en attente (disque C: sous 5 Go).
