# Contre-vérification Codex : plan du 08/12, point 6 (suivre les changements de classe A / B / C)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Branche `PRES-/plan0812-point6-abc-evolution` : `git diff d791dc7ab...HEAD`.

## Besoin validé par l'utilisateur
- Suivre les changements de classe ABC (un produit passé de A en B).
- Badge sur la fiche article, la suggestion et la classification ABC : flèche verte = montée, tiret noir gras =
  maintien, flèche rouge = descente ; texte « A → B (déc.) », « B depuis déc. » ; départ sans flèche.
- Historique écrit seulement quand la classe change, par les deux voies (reclassement automatique, « Appliquer
  aux fiches ») : produit, ancienne, nouvelle, date, origine, utilisateur.
- Écran ABC : colonnes « Évolution » (enregistrée vs précédente) et « Si appliqué » (calculée vs enregistrée, pâle,
  compteur N montent / N descendent).
- Au reclassement automatique, un produit classé sans vente sur la période passe en C.

## Ce qui a changé
- Migration `V8.3.9__abc_historique_classes.sql` : table `t_famille_classe_abc_histo`, paramètre `ABC_HISTO_DEBUT`.
- `AbcReclassWriter` : INSERT…SELECT de l'historique avant l'UPDATE de la classe, même transaction ; `applyChunk`
  (REQUIRES_NEW, AUTO) et `applyChunkCourant` (REQUIRED, APPLIQUER) ; date à la seconde.
- `AbcAnalysisServiceImpl` : `applyClassification` passe par l'écrivain ; `autoReclassifyIfDue` : passage en C des
  produits classés actifs absents du résultat, seulement si la classification est complète et non vide ; `grid` :
  `classeEnregistree`, `siApplique`, compteur `summary.siApplique`.
- `EvolutionAbc` (règles), `EvolutionAbcService` (lecture groupée), `POST v1/articles/abc/evolutions`.
- Écrans : `PrestigeAbc` (correctifs-affichage.js), `AbcManager.js`, `SuggerercdeManager.js`, commande `add.js`,
  `detailArticle.js`.
- Tests : `EvolutionAbcCoherenceTest` (20 000 cas), e2e `src/test/e2e/reappro/test-evolution-classe-abc-0812.js`.

## Questions (pour chaque point : fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. Le passage en C des produits sans vente peut-il déclasser à tort (procédure en échec, emplacement, produits
   détail/déconditionnés, produits désactivés, filtre de la procédure) ? Est-il sûr de le limiter au reclassement
   automatique ?
2. Historique : exactitude (avant / après, première classification, identifiant de classe inconnu), doublons,
   cohérence de date entre l'historique et `dt_UPDATED_CLASSE_ABC`, déclencheur `t_famille_before_upd_tr`.
3. Performances : INSERT…SELECT par paquets de 500, `classesEnregistrees()` à chaque page de grille (table entière),
   sous-requête « dernier changement » dans `EvolutionAbcService`, appel supplémentaire par page de suggestion.
4. Règles du badge : cas limites (tolérance 2 s, fuseau, changement d'année, classe posée hors des deux voies).
5. Écrans : régression possible sur la suggestion (saisie en cours, pagination, défilement), la commande, la fiche
   (bandeau sur une ligne), l'écran ABC (état de colonnes mémorisé, exports) ; échappement HTML ; info-bulles.
6. Sécurité : le point d'entrée `evolutions` (droits, taille, injection) ; texte des journaux.
7. Les tests prouvent-ils ce qu'ils annoncent (oracles, nettoyage complet, faux code qui passerait encore) ?
8. Toute autre erreur : règles de `CLAUDE.md`, textes.

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
