**Relecture du commit `0173bb2df` — 5 défauts relevés.**

| Gravité | Scénario | Fichier:ligne |
|---|---|---|
| Élevée | La grille est rechargée pendant la confirmation TVA. Le bouton reste superposé à une autre ligne et valide la correction de l’ancien produit. | `order/action/add.js:1200-1204`, `correctifs-affichage.js:3002-3053` |
| Élevée | Pendant l’enregistrement du constat A, « À régulariser » prépare B. `nouveau()` refuse, mais `preparer()` remplace quand même les lignes. La réponse rattache B à l’identifiant de A. | `ConstatsLivraison.js:186-203,321-326` |
| Moyenne | Une ouverture GET lancée avant un enregistrement revient après sa réussite. Le POST n’invalide pas `saisie` et l’ancien constat remplace celui qui vient d’être enregistré. | `ConstatsLivraison.js:226-232,359-375` |
| Moyenne | Une correction TVA revient après fermeture de la commande. Une autre grille portant `gridpanelID` peut être modifiée ou rechargée, avec reprise intempestive du focus. | `order/action/add.js:1227-1249` |
| Moyenne | Une recherche produit lente du constat A empêche l’enregistrement du nouveau constat B pendant 60 secondes au maximum. Le compteur est partagé entre les saisies. | `ConstatsLivraison.js:166-170,258-275,302-305,365` |

**Contrôles satisfaisants** — droit `P_BT_UPDATE`, verrouillage et comparaison du taux, journalisation des changements de taux, protection du double clic sur la confirmation, points B et C du retour précédent. Aucun blocage permanent du compteur identifié.

**Index V9.1.4** — pertinent pour les recherches par période. Attention au checksum Flyway si cette migration a déjà été appliquée (`V9.1.4__controle_duplicatas.sql:20`).

Relecture statique uniquement. Aucun fichier modifié, aucun build, test ou SQL exécuté.