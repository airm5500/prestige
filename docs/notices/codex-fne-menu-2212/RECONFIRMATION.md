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
| 3c : clé illisible, retour au fichier bloqué | Oui | Corrigé. `retourAuFichierAvecUneCleIllisible`, en échec sur l'ancien code |
| 8 : même compte écrit autrement (`:443`) | Oui | Corrigé : même clé = même compte. `memeCleVeutDireMemeCompte` |
| `NULL` non typé dans la requête des listes | Non | L'e2e montre la référence de test à l'écran |

## Défauts remis à l'essai
Repli du compte Test sur la Production, clé non masquée, clé gardée pour un autre serveur : 3 tests unitaires en échec. Mode relu à l'envoi : l'e2e échoue, la facture part sur le compte Production du faux serveur.

## Clé illisible : défaut trouvé par le nouveau test, avant la troisième relecture
Clé de Production illisible : le contrôle « même clé » était sauté et le passage en Test accepté. Une clé de Production saisie par erreur dans le compte Test serait partie en réel. Corrigé : passage en Test refusé. `sansCleProductionLisibleLeTestNePeutPasEtreVerifie` (en échec avant), e2e « Clé de Production illisible » et « Clé de Test illisible ».

## Troisième relecture (`codex-3.log`)
| Point | Reconfirmé | Suite |
|---|---|---|
| Contrôle « même clé » absent à l'envoi | Oui, gravité faible (il faut changer le fichier du serveur pendant le mode Test) | Corrigé : refait avant chaque envoi. `fichierDevenuLeCompteDeTestBloqueLEnvoi`, en échec avant |
| Clé saisie pour l'adresse du fichier : suit le fichier s'il change de serveur | Oui | Corrigé, et le cas inverse aussi. `uneCleNeSuitPasUnChangementDuFichier`, en échec avant |
| Enregistrement en Test avec Production illisible : non testé | Oui | `enTestActifProductionIllisibleBloqueEnregistrementEtEnvoi`, en échec avant |
| Test e2e : droit et tables laissés après une préparation ratée | Oui | Corrigé, vérifié avec le port occupé : base identique avant et après |
| Test e2e : dossier temporaire laissé | Oui | Corrigé |
| Clé maître de chiffrement invalide : pas de réparation par l'écran | Oui, préexistant (commun aux extranets) | Non corrigé ici ; l'envoi est bloqué, rien ne part |
| Récupération automatique qui envoie la clé à l'adresse de la facture | Oui, préexistant | Déjà signalé |

## Quatrième relecture (`codex-4.log`)
Aucune régression pour une officine configurée par le fichier.
| Point | Reconfirmé | Suite |
|---|---|---|
| Fichier changé à la fois de serveur et de clé (devenue celle de Test), avec une adresse de Production saisie | Possible, sans conséquence réelle | Non retenu : la pièce part sur le compte Test contrôlé à la bascule. Interdire la clé du fichier bloquerait un cas légitime (compte de test resté dans le fichier, Production saisie à l'écran) |
| Anciennes lignes avec clé et sans adresse | Sans objet | La table n'est en service nulle part |
| Test e2e : suppression du dossier avant la remise en état | Oui | Corrigé : après, et sans effet sur la remise en état |

## Volet du menu sur providence
`test-volet-menu-referme-2211.js` échoue aussi sans la branche (9bd68af14 déployé sur domain8, même attente du menu « Statistique sur TVA ») : le compte d'essai n'a pas trois droits. Droits prêtés puis retirés : vert sans la branche et avec la branche.

## Écran de groupe : défauts antérieurs constatés par le test
- Bouton « avoirs du groupe » jamais affiché (`NB_CERTIFIEES` absent). Le test ajoute ce champ à la réponse, dans le navigateur, pour jouer le vrai bouton.
- « Voir les différentes factures » lève une erreur JavaScript à chaque ouverture (`facturegroupe.js` n'appelle pas `callParent`).
