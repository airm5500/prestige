# Laboratoires et gammes (09/12) : compte rendu de la contre-vérification

Écrans « Laboratoire produits » et « Gamme produits » (GESTION DU STOCK). Branche `PRES-/laboratoires-gammes-0912`,
base `d791dc7ab`. Pour chaque point de `RETOUR_CODEX.md` : l'avis de Codex, la reconfirmation, le test et la
correction. Seul un point prouvé par un test qui échoue est corrigé.

## Défauts traités, prouvés avant correction

| Défaut | Test en échec sur l'ancien code | Correction |
|---|---|---|
| `POST v1/laboratoireproduits` `{"libelle":...}` sans `id` : « succès », aucune ligne (même chose pour les gammes) | `LaboratoireGammeCreationSansIdentifiantTest` : 2/2 en échec (0 ligne) | `enregistrer` : identifiant connu = modification, sinon création sous un identifiant neuf |
| Recherche avec texte : requête mal formée, liste vide, total 0 | `LaboratoireGammeRechercheCoherenceTest` en échec ; e2e : 8 rapprochements en échec | Filtre commun à la liste et au total |
| Libellé enregistré avec ses espaces autour ; doublon accepté (« alpha » en minuscules précédé d'espaces) | e2e : création « Éléa » et doublon en échec | Libellé et code sans espaces autour ; refus « … existe déjà » |
| Recherche lancée depuis la page 2 restée en page 2 | e2e « la recherche repart de la page 1 » | `loadPage(1)` ; après enregistrement ou suppression, page courante (comme avant) |

Avant / après : e2e 5/18 puis arrêt sur l'ancien code ; 47/47, puis 55/55 après les ajouts ci-dessous.

## Points de Codex

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Création et doublons usuels corrigés ; une ligne `DESABLE` de même nom bloque une création | Les suppressions de l'écran sont définitives : une ligne `DESABLE` ne vient que d'ailleurs. L'index unique de la base la bloquait déjà (erreur 500) ; elle est maintenant refusée avec un message | Remarque |
| 2 | Deux enregistrements simultanés du même nom : le second tombe sur l'index unique (erreur générique) | Préexistant (l'ancien code n'avait aucun contrôle), aucune donnée fausse possible : l'index refuse. Pas de test qui le prouve | Suspecté, non corrigé |
| 3 | `%` et `_` gardent leur sens de jokers | Comportement voulu pour une recherche ; aucun libellé réel concerné (base vide hors appaul) | Remarque |
| 4 | Le message de refus reprend le libellé saisi et `Ext.Msg.alert` l'interprète en HTML | **Confirmé**, introduit : e2e « libellé à chevrons » 2 échecs (une balise `<i>` créée) | `Ext.String.htmlEncode` du message ; e2e 55/55. La colonne Libellé de la grille affiche aussi le libellé en HTML : préexistant, hors de ce correctif, signalé en suite |
| 5 | Autres appelants (Stats, fiche article) passent par `CommonServiceImpl`, inchangé | Vérifié : seules les deux ressources de gestion appellent les méthodes modifiées | Remarque |
| 6 | Ergonomie : 1366 × 768, 1920 × 1080, molette, page précédente, boutons qui reçoivent le clic non couverts | **Confirmé** (couverture exigée par `CLAUDE.md`) | Ajouté à l'e2e pour les trois tailles et les deux écrans : vert sans changement du code |
| 7 | Assertion « ligne inchangée » trop faible ; tests unitaires simulés | **Confirmé** pour l'assertion | Comparaison identifiant, libellé, code, état, date de création : verte. Les simulations unitaires sont complétées par l'e2e sur la vraie base |

## Avant de dire « fini »

- **Où la donnée apparaît** : grille de l'écran (libellé, code), barre de pages (total), message de refus, base
  (`laboratoire`, `gamme_produit`) → rapprochement ligne par ligne dans `src/test/e2e/laboratoires/test-laboratoires-gammes-0912.js`
  après chaque création, recherche, page, modification et suppression.
- **Règles** : liste et total sur le même filtre, actifs seuls, texte sans espaces, page appliquée →
  `LaboratoireGammeRechercheCoherenceTest` (2 000 cas, graine fixe, analyseur Hibernate réel). Une création = une ligne
  neuve, modification = même identifiant et date de création, refus = rien ne bouge, jamais de doublon selon la
  collation de la base → `LaboratoireGammeEnregistrementCoherenceTest` (3 000 opérations).
- **Traces attendues (bilan)** : seules les lignes `ZZE2E LG` créées puis retirées par l'icône « Supprimer » ; nombre de
  laboratoires et de gammes revenu à l'état d'avant ; empreinte des 22 596 produits inchangée.
- **Cas variés** : accent, apostrophe, espaces autour, chevrons, 19 lignes sur 2 pages, recherche au milieu du mot, par
  code, sans résultat, vide, depuis la page 2 ; doublon de libellé (casse, espaces) et de code ; modification vers le
  nom d'une autre ligne ; identifiant absent, vide, inconnu.

# Suite du 10/12 : les trois défauts préexistants

## Défauts traités, prouvés avant correction

| Défaut | Test en échec sur l'ancien code (`3e40fecfc`) | Correction (`1e74acad6`) |
|---|---|---|
| L'icône « Supprimer » effaçait au premier clic | e2e « le premier clic seul ne supprime rien » : la ligne part aussitôt | `PrestigeConfirmation.icone` : premier clic « Supprimer ? », second clic la suppression, retour seul au bout de 5 s |
| Ligne rattachée à des produits : erreur 500 (clé étrangère de `t_famille`) | `LaboratoireGammeSuppressionRattacheTest` 2/2 en échec (suppression acceptée, puis refus de la base) | `retirer(id)` compte les produits et refuse avec le nom et le nombre ; `deleteById(String)` délègue |
| Grille : libellé (et code) rendus en HTML | e2e « libellé à chevrons affiché en texte » : une balise `<i>` créée | `renderer: Ext.util.Format.htmlEncode` |

Avant / après : e2e 25/31 puis arrêt sur `3e40fecfc` ; 69/69 sur `1e74acad6`. Unitaires 7/7 (dont
`LaboratoireGammeSuppressionCoherenceTest`, 2 000 suppressions).

## Points de Codex (2e passe, `RETOUR_CODEX_1012.md`)

Le test d'écran n'a pas été rejoué par Codex dans cette passe : la campagne du validateur de la session principale
tenait le verrou global. Codex a rejoué les tests unitaires (7/7) et relu le code.

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Comptage par association, produits désactivés compris (comme la clé étrangère) ; refus explicite d'un identifiant inconnu | Exact. L'e2e prouve le refus sur la vraie base (1 produit rattaché) | Remarque |
| 2 | Rattachement validé entre le comptage et la suppression : la base refuse (500) | Fenêtre de quelques millisecondes ; aucune donnée fausse possible, la clé étrangère refuse. Pas de test qui le prouve | Suspecté, non corrigé |
| 3 | Une confirmation armée survit au rechargement de la grille et supprimerait la première ligne | **Confirmé** : e2e « confirmation armée puis page suivante » en échec sur les deux écrans (bouton resté à l'écran) | Les confirmations ouvertes sont retirées à chaque rechargement de la grille ; e2e vert |
| 4 | Listes déroulantes des écrans Stats et de la fiche article : libellé rendu en HTML | Préexistant, hors des trois défauts demandés | Signalé en suite |
| 5 | Suppression de la dernière ligne d'une page 2 | Comportement d'avant gardé (rechargement de la page courante) | Remarque |
| 6 | Le faux gestionnaire d'entités accepte toute requête sur `TFamille` ; double-clic non testé | Mapping prouvé par l'e2e sur la vraie base. **Double-clic ajouté** à l'e2e : aucune suppression | Test ajouté, vert sans changement du code |
| 7 | Le nettoyage du test pouvait effacer des écritures concurrentes sur le produit d'essai | **Confirmé** à la lecture (base partagée) | Le test ne remet à vide que la valeur qu'il a posée et retire seulement les lignes d'historique dont il a relevé l'identifiant ; bilan vert |

e2e final : **76/76** sur domain7 (`laborex_v1_db`), bilan exact : laboratoires, gammes, produits, historique du produit
d'essai ; les marques « mois à recalculer » écrites par la base à chaque rattachement sont la trace attendue.

## Points de Codex (3e passe, `RETOUR_CODEX_1012b.md`, commit `fd1b75808`)

Codex a rejoué le test d'écran : **76/76**, puis contrôlé la base : aucune ligne `ZZE2E LG`, produit d'essai rendu,
historique revenu à 174 lignes.

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Le point 3 est réglé pour les rechargements ; glisser la barre de défilement n'est pas vérifié | La grille est paginée par 20 lignes ; aucun test en échec | Remarque |
| 2 | Le retrait des confirmations au rechargement porte sur tout le document : il peut fermer celle d'un autre écran | Les grilles Laboratoire et Gamme ne se chargent que lorsque leur écran est affiché (ouverture, recherche, page). Une confirmation d'un autre écran encore ouverte à ce moment appartient à un écran qu'on vient de quitter : la retirer est voulu. Aucun test ne le met en défaut | Faux positif, non corrigé |
| 3 | Pas de rechargement automatique dans ces contrôleurs | Exact | Remarque |
| 4 | Le relevé des lignes d'historique (trois requêtes séparées) pourrait inclure une ligne écrite au même instant par une autre session sur le même produit | Possible en théorie seulement, aucun écart observé ; le bilan compte exactement 2 lignes par rattachement, il échouerait | Suspecté, non corrigé |
