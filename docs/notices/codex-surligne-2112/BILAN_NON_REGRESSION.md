# Correctif « nom surligné puis effacé après l'ajout d'un produit » : bilan de non-régression (21/12/2026)

Branche `PRES-/ajout-sans-surlignage-2112`, commit d95c39a2c, issue de l'intégration ab25a11bf.
Paquet d'essai : `prestige-officine-2026-12-21-d95c39a2c.war`.
Essais sur domain7 (corrigé) et domain2 (ancien code ab25a11bf), tous deux sur la base plaque, un test à la fois.

## Tests au vert sur le corrigé

| Test | Résultat |
|---|---|
| test-ajout-sans-surlignage-2112, nouveau, cas A à E, rapprochement grille = base et bilan | 48/48 (35/39 sur l'ancien code : les 4 contrôles du surlignage échouent) |
| test-creation-vente-coherence-1911 | 16/16 |
| ajout refusé ou panne, 3 modes | 28/28 |
| double Entrée | 27/27 |
| scan pendant la recherche | 51/51 |
| curseur perdu | 34/34 |
| réponse de la liste de recherche | 49/49 |
| endurance, 500 ventes dans le même onglet | 19/19 |
| frappe et affichage, avec mesure de temps | 15/15 |

## Échecs préexistants : même résultat sur l'ancien code

| Test | Ancien code | Corrigé |
|---|---|---|
| touche en début de vente | 3/4, liste à un seul produit jamais obtenue | 3/4 |
| mises en page de la clôture | 24/25, clic qui n'aboutit pas | 24/25 |
| ancienne liste de recherche | 21/24, précondition de données et mode « actuel » | 21/24 |
| assurance, reprise d'une vente en attente | 25/27, point 6 et colonne « C » au retour | 25/27 |

À 18:18, le test assurance avait donné 26/27 sur l'ancien code. Rejoué à 19:48 dans les mêmes conditions que le corrigé,
il donne 25/27, avec le même écart. La colonne « C » dépend du réglage KEY_LIGNE_COMPTANT_VO, qui peut avoir été
modifié entre-temps par un autre test.

## Contre-vérification par Codex

Voir `RETOUR_CODEX.md` : avis favorable avec réserves.

- **2.3**, valeur du produit perdue pendant que le champ est vidé. Reconfirmée non reproduite. Le cas E a été ajouté :
  seconde Entrée et clic sur la grille pendant l'ajout, puis refus. Il passe dans les 3 modes.
- **2.5**, réponse d'erreur tardive qui remettrait le nom dans une autre vente. Défaut préexistant, seulement suspecté.
  Il n'est pas corrigé, faute de test qui échoue.
- **2.6**, fragilités de la file de rejeu. Préexistantes, non corrigées.

## Incident pendant les essais

Le lanceur coupait les tests au bout d'une heure : une première endurance a été interrompue à la vente 382, avant son
propre nettoyage. Ses 382 ventes d'essai ont été retirées, avec leurs mouvements. Le stock des 9 produits a été remis
à sa valeur de l'instantané de 00:05, et aucun mouvement n'avait eu lieu sur ces produits depuis. L'endurance a ensuite
été rejouée en entier : 19/19.
