# Écran des factures de groupe, avoirs FNE (22/12) : reconfirmation

## Défauts corrigés
| Défaut (ancien) | Correction | Test en échec avant |
|---|---|---|
| Bouton « avoirs du groupe » et icône « déjà certifiée » jamais affichés | `CertificationsGroupe` fournit `NB_CERTIFIEES` (réel) et `NB_CERTIFIEES_TEST` ; l'écran choisit selon le mode | e2e « Groupe certifié en partie », « Groupe certifié en Test » |
| Erreur JavaScript à l'ouverture de « Voir les différentes factures » | `facturegroupe.js` est la fenêtre, au lieu d'en créer une seconde | e2e « Aucune erreur JavaScript », « Détail du groupe » |

Choix faits en même temps : bouton réservé au droit `AUTORISATION_AVOIR_FNE`, comme l'avoir d'une facture seule ; confirmation dans le bouton, plus de fenêtre ; hauteur du détail adaptée à 1280x600.

## Première relecture (`codex.log`)
| Point | Reconfirmé | Suite |
|---|---|---|
| Confirmation réduite à « Confirmer ? » | Oui, introduit | Corrigé : nombre, compte, groupe, « définitif ». e2e « le bouton de confirmation annonce » |
| Marque de test fixe | Oui, introduit | Corrigé : marque propre à l'exécution |
| `GROUP_CONCAT` tronqué | Non : limite de 1 048 576 caractères (MariaDB 10.6), 255 utilisés au plus | - |
| Mode changé pendant la confirmation des avoirs non testé | Oui | e2e ajouté |
| Deux postes émettent le même avoir en même temps | Oui à la lecture, préexistant (existe aussi pour une facture seule), non prouvé par un test | Signalé |
| Avoir émis, puis échec de l'annulation locale compté comme un succès | Oui à la lecture, préexistant | Signalé |
| Recherche du détail sans effet (`search_value` envoyé, `query` lu) | Oui à la lecture, préexistant | Signalé |
| Liste rechargée sans son groupe après une suppression | Oui à la lecture, préexistant | Signalé |
| `EditFactureManagerSo.js` n'envoie pas le groupe | Oui à la lecture, préexistant | Signalé |

Rejoué sur domain6 / laborex_v1_db : 96 contrôles d'écran, 39 tests unitaires.

## Seconde relecture (`codex-2.log`)
| Point | Reconfirmé | Suite |
|---|---|---|
| Texte de confirmation sans numéro de facture : deux factures du même groupe se confondent | Oui, introduit | Corrigé : numéro ajouté. Le test exige le texte exact ; en échec sur l'ancien texte (94/96), vert ensuite (96/96) |
