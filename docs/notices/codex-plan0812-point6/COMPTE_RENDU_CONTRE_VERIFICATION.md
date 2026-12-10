# Plan du 08/12, point 6 : compte rendu

Branche `PRES-/plan0812-point6-abc-evolution`, commit `182dcb2f8`. Migration `V8.3.9__abc_historique_classes.sql`.

## Ce qui est livré
- Historique `t_famille_classe_abc_histo` : une ligne par changement de classe (avant, après, date, origine AUTO /
  APPLIQUER, utilisateur), écrite dans la même transaction que la classe, par les deux voies. Première classification :
  ligne sans classe avant (départ sans flèche).
- Reclassement automatique : un produit actif classé, absent du résultat (sans vente sur 12 mois), passe en C ;
  seulement si la classification est complète et non vide. Compte rendu `sansVenteEnC`.
- Badge : flèche verte (montée), flèche rouge (descente), tiret noir gras (maintien) ; « C → A (déc.) »,
  « B depuis déc. », « B maintenue » ; fiche article (signe + texte), suggestion et commande en cours (signe, détail en
  info-bulle), écran ABC (colonne « Évolution »).
- Écran ABC : colonne « Si appliqué » (pâle) et compteur « Si appliqué : N montent, N descendent ».
- Exports ABC inchangés (colonnes listées une à une).

## Endroits où la donnée apparaît, et test de rapprochement
Base (classe, historique), écran ABC (Évolution, Si appliqué, compteur), fiche article, suggestion, commande en
cours : `src/test/e2e/reappro/test-evolution-classe-abc-0812.js`, produit par produit.

## Règles de calcul, et test de cohérence
Sens du badge, texte, mois et année, maintien, première classification, « Si appliqué » (antisymétrie) :
`EvolutionAbcCoherenceTest` (20 000 cas, graine 20261209, et cas choisis).

## Traces attendues, et test de bilan
- Appliquer : 1 249 lignes d'historique = exactement les produits dont la classe change (ou reçoit sa première classe),
  origine APPLIQUER, utilisateur ; classes = calcul ; même date que la fiche.
- Automatique : 1 256 lignes AUTO = exactement les produits dont la classe change ; fiche active A sans vente → C ;
  C sans vente et fiche désactivée inchangées.
- Remise en état : classes et dates de toutes les fiches, paramètres, historique, lignes du déclencheur
  `t_famille_history` (copie de chaque mise à jour de t_famille), données d'essai.

## Cas variés
Montée C → A, descente A → C, maintien B, première classe, sans vente A → C, déjà en C, fiche désactivée.

## Échec d'abord, puis réussite
e2e : 0/2 sur l'ancien code (table absente), 3/5 avec la table posée (ni compteur ni colonnes), 28/28 sur le nouveau.
Défaut trouvé en cours de route et corrigé : la colonne « Évolution » gardait la valeur d'avant « Appliquer »
(cache du chargement précédent) ; le cache est vidé à chaque chargement.

## Non-régression (domain9, laborex_v1_db)
abc-lenteur 34/34, suggestion-dispo-abc 18/18, infobulle-classe 9/9, suggestion-defilement 32/32,
suggestion-lenteur 37/37, commande-boutons 11/11, commande-en-cours 5/5, detail-article-une-ligne 34/34,
detail-article-rapidite 6/6, detail-article-un-seul-calcul 25/25, fiche-ordonnancier 29/29, champ-periode 69/69,
selecteur-periodes 35/35, effet-ajout-commande 11/11, suggestion-nettoyage 18/18, double-clic-fenetres 15/15.

## Contre-vérification Codex (`RETOUR_CODEX.md`) : avis, reconfirmation, suite
1. Fiches détail déclassées en C : **faux positif en pratique** ; aucune fiche détail n'a de classe (laborex_v1_db :
   0 sur 428, capitale : 0 sur 440) et aucune des deux voies n'en classe. Pas de correction.
2. Procédure en échec = mois marqué fait : **préexistant** ; le passage en C est gardé (liste vide = rien) ; à décider.
3. Historique en concurrence (deux applications simultanées) : suspecté, non prouvé ; pas de correction.
4. Coût (classes enregistrées relues à chaque page, appel des badges par page) : remarque ; les tests de lenteur ABC
   et suggestion restent dans leurs plafonds.
5. Tolérance 2 s, fuseaux : suspecté, sans effet mesuré.
6. Réponse tardive d'une fiche affichée sur la suivante, marqueurs laissés si l'appel échoue : suspecté, non prouvé.
7. Le compteur suit la recherche et le filtre stock, « Appliquer » non : remarque (le compteur décrit la liste affichée).
8. Point d'entrée `evolutions` : connexion exigée, paramètres liés, 1 000 identifiants au plus : remarque.
9. Oracles du test : remarques retenues pour une prochaine passe (dates de toutes les écritures automatiques).
10. Nettoyage du test par seuil d'identifiant (base partagée) : remarque ; le test se lance seul, sous verrou.
