# Reconfirmation des points de Codex : comptes FNE Production et Test (22/12)

Chaque point a été relu dans le code avant d'agir.

## Corrigés
| Point | Constat reconfirmé | Correction | Test |
|---|---|---|---|
| 1 | Mode relu à l'envoi et non à l'ouverture de la confirmation : un choix fait en Test pouvait partir en réel | Mode figé à l'ouverture (`modeVu`), facture seule et groupe | e2e « Mode changé pendant que le choix était ouvert » |
| 2 | Demande sans mode acceptée telle quelle | Mode absent = Production, ce que l'écran affiche alors ; refus si l'officine est en Test | e2e « Demande sans mode » |
| 3 | Adresse modifiable en gardant la clé : elle partait vers un autre serveur | Autre serveur = nouvelle clé exigée ; retour à l'adresse du fichier = clé du fichier | e2e « Clé liée à son serveur », `laCleResteLieeASonServeur` |
| 11 | Message de la plateforme recopié tel quel | Clé masquée | e2e « Refus de la plateforme », `laCleEstMasqueeDansUnMessageDistant` |
| P2 | Réponse complète lue pour les seules icônes | Non lue par les listes | - |

## Non retenus
| Point | Raison |
|---|---|
| 4 (bascule pendant un envoi) | Voulu : une opération finit sur le compte choisi au départ. Changer de compte au milieu d'un groupe serait pire |
| 5 (compte modifié entre certification et avoir) | La plateforme refuse un avoir sur une pièce d'un autre compte ; rien n'est annulé dans Prestige sur un refus |
| 9 (ligne de mode effacée) | Aucun code ne l'efface |
| 10 (avoir partiel) | Aucun appelant |
| 12 | Le bloc `company` est le seul emplacement de la clé constaté ; à revoir si la FNE change |
| 13 (section 3, clé dans la page à la saisie) | Inévitable : l'utilisateur la tape. Elle n'est jamais renvoyée |
| 17 | L'édition reste celle d'une facture ordinaire, sans numéro FNE |

## Préexistants, signalés sans être corrigés ici
- 6 : rattachement manuel sans contrôle d'origine.
- 7 : récupération automatique qui envoie la clé à l'adresse enregistrée sur la facture.
- 8 et 9 (synthèse) : double envoi simultané ; envoi réussi puis échec de l'enregistrement local.
- 15 (section 4) : `NB_CERTIFIEES` n'est fourni par aucun code serveur, l'icône d'avoir de groupe n'apparaît donc pas.
- 20 : clé de chiffrement dans la même base.

## Seconde relecture (`codex-2.log`)
| Point | Reconfirmé | Suite |
|---|---|---|
| 3a : adresse vidée puis remplacée, clé gardée | Oui | Corrigé : la clé part avec l'adresse. e2e « adresse vidée », `laCleNeChangeJamaisDeServeur` (20 000 suites) |
| 3b : retour à l'adresse du fichier sur le même serveur, clé saisie gardée | Oui | Corrigé, même test unitaire |
| 3c : clé illisible, retour au fichier bloqué | Oui | Corrigé dans le code ; non rejoué par un test |
| 8 : même compte écrit autrement (`:443`) | Oui | Corrigé : même clé = même compte. `memeCleVeutDireMemeCompte` |
| `NULL` non typé dans la requête des listes | Non | L'e2e montre la référence de test à l'écran |

## Défauts remis à l'essai
Repli du compte Test sur la Production, clé non masquée, clé gardée pour un autre serveur : 3 tests unitaires en échec. Mode relu à l'envoi : l'e2e échoue, la facture part sur le compte Production du faux serveur.
