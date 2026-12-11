# Compte rendu de la contre-vérification Codex : plan du 08/12, point 10

Codex a relu la branche en lecture seule (`RETOUR_CODEX.md`, 14 points). J'ai reconfirmé chaque point dans le code, à
l'endroit cité. Je n'ai corrigé que les points prouvés par un test d'écran qui échouait.

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | Suspecté, élevée : deux lignes du même stock partent du même « avant » | **Confirmé, introduit.** Le stock passe de 35 à 30 puis remonte à 33 au lieu de 35 : 2 boîtes perdues. | Ajustement, cas 5b : même produit sur deux lignes (deux lots, −2 et −3). Échoue sur le code de la branche avant correction, passe après. | Une table `courants`, indexée par stock, enchaîne l'avant et l'après d'une ligne à l'autre, pour les ajustements comme pour les retours (`AnnulationStockService`). |
| 2 | Suspecté : les lots recrédités peuvent différer des lots débités | Remarque. Seuls les totaux sont garantis : la validation ne garde pas le détail par lot. Chaque lot est plafonné à sa quantité reçue (règle `remiseAuxLots`, 20 000 cas). | Le total des lots est vérifié par les deux tests d'écran et par `remiseAuxLotsBorneeEtExacte`. | Aucune. Une exactitude lot par lot demanderait d'enregistrer les lots débités à la validation : c'est une évolution à part. |
| 3 | Suspecté : réserve, emplacement pris sur le rattachement actuel du créateur | Suspecté, non prouvé. Il faudrait muter un utilisateur pendant le test ; aucun test ne le reproduit à ce jour. | Aucun. | Aucune. Point laissé ouvert. |
| 4 | Remarque : sens des inverses | Conforme. Un 07 négatif donne un 08 positif, un 08 donne un 07, un 09 donne un 09 négatif. Une ligne à zéro est ignorée. Les manquants ne touchent pas au stock. | Tests d'écran : bilan des mouvements par type et par signe ; cas des manquants. | Aucune. |
| 5 | Suspecté : une clôture d'inventaire sans mouvement 04, ou à la même seconde, n'est pas détectée | Suspecté, non prouvé. Le test insère directement un 04 ; il ne passe pas par l'écran d'inventaire. | Retour : refus après un 04 inséré. | Aucune. Point laissé ouvert : il faut un test qui passe par la vraie clôture d'inventaire. |
| 6 | Remarque : concurrence | Les en-têtes sont verrouillés, la trace porte une clé unique et le stock est relu sous verrou. Le double clic est bloqué à l'écran par `prestigeEnCours`. | Double annulation refusée (tests d'écran). Les annulations simultanées n'ont pas de test. | Aucune. |
| 7 | Suspecté : avoir ou réponse PharmaML pendant l'annulation | Non prouvé. Le refus pour avoir reçu est testé ; la course entre les deux opérations ne l'est pas. | Retour : refus pour avoir. | Aucune. |
| 8 | Remarque : droits et garde-fous | Conforme. | Tests d'écran : sans le droit, « Autre » sans texte, inverse refusé, JSP gardées. Le garde-fou de `ReserveServiceImpl` n'a pas de test d'écran. | Aucune. |
| 9a | Suspecté : un retour des manquants annulé bloque un nouveau retour des manquants | **Confirmé, introduit.** La réponse renvoyait « existe déjà » et `deja:true`. | Retour, cas 5b : manquants. Échoue avant la correction, passe après. | `ManquantsReceptionService.retourExistant` exclut désormais l'état annulé. |
| 9b | Suspecté : l'annulation écrase aussi le statut des lignes supprimées | Sans effet. La validation traite déjà ces lignes. Ce comportement est **préexistant** et reste suspecté. | Aucun. | Aucune. Signalé à part. |
| 10 | Remarque : 09 négatif, clé `ANNUL-`, états | Le suivi additionne avec le signe : vérifié par l'écran de suivi des mouvements dans le test de retour. La valorisation et le tableau de bord n'ont pas été rapprochés. | Retour : rapprochement avec l'écran de suivi des mouvements. | Aucune. |
| 11 | Remarque : couverture des traces | Les colonnes `lignes` et `quantite` sont relues par les tests en base ; aucun lecteur applicatif ne les lit. Le reste est relu. | Bilans des deux tests d'écran. | Aucune. |
| 12 | Suspecté : les oracles ne vérifient que des totaux | En partie fondé. Le cas 5b ajoute le chaînage ligne par ligne (avant = après de la ligne précédente). L'exactitude lot par lot n'est pas vérifiée, voir le point 2. | Cas 5b. | Test renforcé. |
| 13 | Suspecté : nettoyage incomplet | `t_lot.dt_UPDATED` n'est pas restauré ; c'est sans effet métier. Le nettoyage se fait par les identifiants créés, notés dans un fichier. | Aucun. | Aucune. |
| 14 | Remarque : ergonomie | Le cache des motifs est indexé par URL et le texte est affiché littéralement. Les tests n'utilisent que la taille 1600 × 950. | Aucun test aux autres tailles. | Aucune. Reste à faire. |

## Défauts préexistants suspectés, hors de ce point

- La validation d'un retour vide `str_COMMENTAIRE`.
- La validation d'un retour reprend les lignes au statut `delete`.
- `SalesServiceImpl.java:1242` : compteur à NULL.

## Résultats

- Tests d'écran sur domain8, base `laborex_audit` :
  - ajustement : 33/33 ;
  - retour : 32/32.
- Les deux tests échouent sur l'ancien code : l'icône « Annuler » n'existe pas.
