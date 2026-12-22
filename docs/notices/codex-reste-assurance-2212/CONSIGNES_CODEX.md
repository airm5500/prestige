# Contre-vérification : assurance au-dessus du reste, bouton des tâches (22/12/2026)

Lecture seule. Arbre : `D:\projet\p3\reste-2212`, branche `PRES-/message-reste-assurance-2212`.
À relire : `git diff aa288386c HEAD` (trois commits).

Demande : sur une ligne de vente assurance, quand le taux saisi pour une assurance dépasse ce que les autres laissent,
le taux est GARDÉ, le calcul NE CHANGE PAS, la caisse est prévenue sous la grille. La question des 100 % annonce les
montants (qui paiera combien, combien avant). Aucune règle de calcul ne doit changer. La double assurance sans prix de
référence ne doit pas changer.

Points à examiner, avec fichier et ligne :
1. `partsDeLaLigne` écrit-elle quelque chose (entités modifiées, tris de collections gérées, flush) ? Peut-elle faire
   échouer ou annuler la saisie ?
2. `PartsDeLaLigne.lire` : même base et même taux que le moteur, dans les trois chemins (minimum, base par
   tiers-payant, ligne marquée), quantité > 1, arrondis, plafonds, ligne au comptant, 1 à 3 assurances ?
3. `VenteCtr.js` : course entre la réponse des montants et Entrée / Échap / autre ligne / vente quittée ; double
   message ; texte exact quand la part est nulle, plafonnée ou inchangée.
4. Droits et contrôles du nouveau point d'accès (même garde que les autres), données exposées, journaux.
5. Tâches : Entrée et Espace arrêtées en capture sur `.tache-prix` : effet sur la sélection, la liste, la confirmation.
6. Régressions possibles sur les autres écrans de vente.

Pour chaque point : gravité, introduit ou préexistant, scénario exact. Finir par « favorable » ou « défavorable ».
