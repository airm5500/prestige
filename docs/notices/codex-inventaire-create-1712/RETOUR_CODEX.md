# Retour de la contre-vérification Codex : création d'inventaire depuis « Évaluation des ventes » (18/12)

Avis complet de Codex : `codex.log` (lecture seule, aucun test lancé).

Conclusion de Codex : avis favorable sur l'optimisation. Elle supprime le traitement quadratique et reporte l'écriture
de l'en-tête après la lecture des stocks. Les réserves portent sur un cas limite du service et sur la solidité du test.

Chaque point a été reconfirmé dans le code avant d'agir. Seul un point prouvé par un test qui échoue est corrigé.

## Service (`InventaireServiceImpl.create`)

| Point | Avis de Codex | Reconfirmation | Test et correction |
|---|---|---|---|
| 1.1 Colonnes | équivalentes | confirmé : mêmes colonnes, NULL explicites, colonnes de mise à jour non insérables | signature identique (toutes colonnes) entre ancien et nouveau code |
| 1.2 Date | même liaison ; `new Date()` désormais après la lecture | confirmé : écart de l'ordre de la seconde, sans effet métier | aucune correction |
| 1.3 Stock NULL | suspecté | aucune fiche active à stock NULL dans capitale, laborex_v1_db et providence (colonne à défaut 0) | non reproductible : aucune correction |
| 1.4 Paramètre répété | valide | confirmé (Hibernate 5.4.3) | lignes `int_NUMBER` = `int_NUMBER_INIT` vérifiées sur 6 858 lignes |
| 2.1 Auto-flush | conservé en mode AUTO | confirmé : réglage de flush laissé par défaut sur la lecture | — |
| 2.2 Appelants | 33 appels, seul le nombre retourné est utilisé | confirmé | — |
| 3 Cache | invalidation ciblée, pas de cache activé | confirmé | — |
| 4.1 Tailles | dans les limites | 7 lectures (dont une partielle) et 14 insertions (dont une partielle) dans le test | — |
| 4.3 Plusieurs fiches actives | règle « première lue » préexistante | aucune fiche active en double dans les trois bases | le test exige désormais zéro doublon dans son jeu d'essai |
| **4.4 Identifiant reçu / table Java** | à corriger | **confirmé** : avec un identifiant suivi d'une espace, SQL retient la fiche, la table Java non ; l'inventaire était annoncé avec 1 ligne et créé vide | `test-inventaire-creation-identifiant-1712.js` (API des prévisions) : ancien code 6/6, nouveau code avant correction **3/6** (1 ligne annoncée, inventaire vide), après correction **6/6**. Correction : lignes construites depuis les fiches retenues |
| 5.1 Verrous, évaluation | aucune écriture anticipée | confirmé ; mesuré par la sonde | — |
| 5.2 Suggestions de réserve | deux inventaires dans une même transaction | préexistant, hors périmètre ; chaque création est maintenant courte | suite possible |

## Test d'écran (`test-inventaire-creation-evaluation-1712.js`)

| Point | Avis de Codex | Reconfirmation | Correction |
|---|---|---|---|
| 6.1 Sonde | `FOR UPDATE` en autocommit : preuve insuffisante | admis : la sonde n'était ni étalonnée, ni bornée à la fenêtre de création | sonde en transaction explicite ; étalonnage par un verrou partagé de 1,5 s tenu exprès, qui doit être vu ; mesures bornées à la fenêtre de création ; toute erreur relevée |
| 6.2 Échec sur l'ancien code | à rejouer | — | rejoué avec la version finale (ci-dessous) |
| 6.3 Restauration des fiches | fragile | confirmé | arrêt avant toute écriture si le jeu d'essai est incomplet ; nettoyages séparés ; fichier de sauvegarde propre au lancement, gardé jusqu'à la remise vérifiée |
| 6.4 Suppression d'un inventaire étranger | risque | confirmé | inventaire retenu seulement s'il est unique, nouveau, du compte du test et au nom de l'évaluation ; sinon rien n'est retiré et les identifiants sont signalés ; recherche refaite dans le nettoyage après une exception |
| 6.5 Chevauchement des connexions | relevé avant le clic | confirmé | horodatages réseau de la requête `user/auth` (envoi, réponse) comparés au clic et à la réponse de la création |
| 6.6 Dates de la signature | NULL et date différente confondus | confirmé | chaque date vaut « NULL », « = » ou « autre » ; contrôle direct des dates et colonnes de saisie des lignes |

## Résultats finaux (domain11, base capitale, 6 861 produits vendus, version finale des deux tests)

| Contrôle | Ancien code | Nouveau code |
|---|---|---|
| Durée de la création | 414 s (FAIL) | 1,7 s |
| Étalonnage de la sonde (verrou de 1,5 s tenu exprès) | vu : 1,498 s | vu : 1,469 s |
| Verrou de la ligne `t_user` pendant la création | « Lock wait timeout » à 2 s, en continu (FAIL) | 0,22 s au plus (25 sondes) |
| Connexions du même utilisateur envoyées pendant la création | 50 s puis refus (FAIL) | 0,07 s, réussies |
| Bilan : un inventaire, 6 858 lignes, 3 produits écartés, stock inchangé, dates et colonnes de saisie | PASS | PASS |
| Signature comparée à celle de l'ancien code | — | identique |
| Total | 15/18 | 19/19 |
| Test d'identifiant (API des prévisions) | 6/6 | 6/6 (3/6 avant le correctif 4.4) |

## Seconde relecture (`CONSIGNES_CODEX_2.md`, `codex-2.log`)

Codex garde le correctif Java en l'état. Il valide le comptage, le dédoublonnage, la sonde en transaction explicite,
l'étalonnage, les horodatages réseau et les dates de la signature.

Ses réserves portent sur les tests. Elles ont été reconfirmées puis corrigées, sans changer le code de production :

| Point | Avis | Correction |
|---|---|---|
| 3.1 Inventaire retiré après une exception | un inventaire d'un tiers, seul candidat, pouvait être retiré | recherche seulement si le clic a eu lieu, et parmi les inventaires créés depuis ce clic (`dt_CREATED`) |
| 3.2 Remise des fiches | contrôle négatif (`<> 'enable'`) | contrôle positif : les trois fiches existent et sont « enable », sinon le fichier de sauvegarde est gardé |
| 2.4 Sonde | attente « maximale observée », pas une borne absolue | libellé corrigé ; écart entre deux sondes au plus 0,2 s ; codes de sortie de la sonde et de l'étalonnage contrôlés |
| 5.1 Test d'identifiant | nom fixe, nettoyage global | nom propre au lancement ; seul l'inventaire créé est retiré ; contrôle des lignes restantes |
| 5.2 Libellé du bilan | « rien d'autre » trop large | libellé ramené aux compteurs |
| 1.3 Journal | un produit reçu sous deux formes est signalé « sans fiche » | remarque, hors du parcours réel : aucune correction |
| 4.2 Connexion pendant la seule lecture | limite admise | la sonde couvre le verrou |

Résultats après corrections (nouveau code, domain11) :
- test d'écran : 19/19 ;
  - création en 1,4 s ;
  - attente maximale observée 0,13 s, écart maximal entre sondes 0,064 s ;
  - signature identique à l'ancien code ;
- test d'identifiant : 6/6.
