## Verdict

**Je déconseille la mise en production en l’état.** J’ai relevé un défaut bloquant dans les appels EJB, plusieurs écarts de calcul et des problèmes de traçabilité.

Relecture effectuée sur `git diff HEAD` et les fichiers non suivis, en lecture seule, sans construction, sans test et sans écriture en base.

## 1. Anomalies bloquantes et majeures

| Gravité | Fichier et ligne | Constat et scénario concret | Origine |
|---|---|---|---|
| **Bloquante** | `ControleTvaBlService.java:101,112,160` | `verifierCommande`, `verifierBon` et `enregistrer` ne sont pas publiques. Elles sont appelées depuis un autre EJB par injection `@EJB`. La vue locale sans interface autorise uniquement les méthodes publiques. Une création ou modification peut donc échouer avec `EJBException`, **même sur mobile, en lot ou avec le paramètre à 0**, puisque l’appel précède le contrôle du paramètre. | Introduit |
| **Majeure** | `ControleTvaBlService.java:179-191` ; `BlvPharmaMl.java:255` | Le calcul PharmaML utilise la quantité livrée alors que le BLV contient aussi la quantité facturée. Exemple avec 12 boîtes commandées, 10 livrées, 8 facturées à 10 000 F et 18 %. Le contrôle retient 18 000 F au lieu de 14 400 F et refuse une TVA correcte. | Introduit dans le contrôle |
| **Majeure** | `ControleTvaBlService.java:182-191` ; `OrderServiceImpl.java:247-261` | Le contrôle additionne toutes les lignes de commande. La création ignore ensuite les produits sans stock actif dans l’emplacement. Si une ligne taxable est ignorée, la TVA proposée et acceptée peut être supérieure à celle des lignes réellement créées. Le récapitulatif pourra ensuite signaler ce même bon. | Écart introduit sur un comportement préexistant |
| **Majeure** | `OrderServiceImpl.java:285` ; `ControleTvaBlService.java:160-174` | Une TVA conservée à la création écrit dans `t_bl_tva_controle`, mais aucune écriture du motif dans le journal n’apparaît dans ce parcours. Une correction ultérieure supprime la ligne de contrôle. La justification initiale devient alors introuvable. | Introduit |
| **Majeure** | `EtatControlBonServiceImpl.java:1025-1038,1189-1194` | La modification vérifie exclusivement le HT commandé avant le nouveau contrôle TVA. Pour 10 boîtes commandées et 6 reçues à 10 000 F, un BL correctement valorisé à 60 000 F peut être refusé parce que le service exige 100 000 F. Impossible de corriger uniquement sa TVA. | Préexistant, toujours incompatible avec la nouvelle règle |
| **Majeure** | `CommandeRessource.java:342-360` ; `ControleTvaBlService.java:185,202-204` | Les deux nouvelles routes vérifient la connexion, mais les recherches par identifiant ne filtrent pas l’emplacement. Un utilisateur connecté connaissant l’identifiant d’une commande ou d’un BL d’un autre emplacement peut obtenir son HT taxable et sa TVA attendue. | Introduit |

Le premier point est confirmé par la [spécification Enterprise Beans, section sur la vue sans interface](https://jakarta.ee/specifications/enterprise-beans/4.0/jakarta-enterprise-beans-spec-core-4.0), qui impose une `EJBException` pour ces appels non publics.

## 2. Concurrence, récapitulatif et fenêtres

| Gravité | Fichier et ligne | Constat et scénario concret | Origine |
|---|---|---|---|
| **Majeure** | `EtatControlBonServiceImpl.java:1000,1040-1053,1167-1168` | La modification charge le bon sans verrou ni contrôle de version. Deux postes peuvent partir du même état, conserver deux TVA différentes et écraser leurs modifications respectives. Le journal peut également présenter une valeur « avant » devenue obsolète. | Concurrence préexistante, étendue à la nouvelle trace |
| **Moyenne** | `StatistiqueTvaRessource.java:172-176,197-202` ; `MemoireRecapTva.java:14` | Une seule mémoire par session. Deux onglets affichent 2025, le second actualise après une correction comptable, puis le premier imprime. Le PDF du premier reprend les chiffres du second, malgré une durée inférieure à dix minutes. L’année, l’utilisateur et l’emplacement sont identiques. | Introduit |
| **Moyenne** | `RecapTva.js:275-284,290-294` | Lors d’un changement d’année, si le calcul principal échoue, seuls les tableaux annuel et par taux sont vidés. La liste des bons de l’année précédente reste disponible sous la nouvelle année sélectionnée. L’export peut alors porter sur une autre année que les lignes visibles. | Introduit |
| **Moyenne** | `ControleTva.js:69-80,173-184` | Après un refus, si le paramètre est désactivé pendant que la fenêtre reste ouverte, une réponse `actif:false` est ignorée. L’ancien refus et le motif obligatoire restent actifs côté navigateur. L’utilisateur peut rester bloqué alors que le serveur accepterait désormais sa saisie. | Introduit |
| **Moyenne** | `ControleTva.js:40,60,75-77,173-184` | Après un refus, l’utilisateur renseigne une raison, modifie le HT ou le BLV puis enregistre immédiatement. Pendant les 300 ms précédant la relecture, l’ancien motif peut être transmis pour une nouvelle TVA attendue. Le serveur accepte ce motif sans vérifier à quel écart il répondait. | Introduit |
| **Moyenne** | `StatistiqueTvaRessource.java:221-234` ; `ControleTvaBlService.java:249-260` | Avec `KEY_CONTROLE_TVA_BL = 0`, la liste est masquée, mais l’URL Excel reste utilisable directement. Elle recalcule et exporte les anomalies et leurs justifications malgré la désactivation. | Introduit |
| **Moyenne** | `ControleTvaBlService.java:53,160-165` | Une modification sans contrôle annoncé laisse subsister l’ancienne justification. Si la TVA passe de 5 000 à 7 000 puis revient à 5 000 par ce parcours, l’ancienne raison réapparaît dans le récapitulatif sans nouvelle confirmation. | Introduit |

## 3. Tests et fiabilité de la couverture

| Gravité | Fichier et ligne | Constat | Origine |
|---|---|---|---|
| **Majeure** | `src/test/e2e/outils/controle-tva-coupe.js:10-14` | Les 23 tests existants modifiés désactivent globalement le contrôle en base. Ils ne démontrent donc pas la compatibilité du double clic, des frais, des numéros semblables et des imports avec le contrôle actif par défaut. | Introduit |
| **Majeure** | `controle-tva-coupe.js:10-14` | Deux processus parallèles peuvent se perturber. Le premier désactive le paramètre, le second lit déjà 0, puis le premier termine et réactive le contrôle pendant le second test. Un arrêt brutal peut également laisser le paramètre désactivé. | Introduit |
| **Moyenne** | `src/test/e2e/achats/zz-front-tva.js:95-97` | Le script intercepte les réponses, simule les refus et retire `controleTva` et `motifTva` avant transmission au serveur. Il ne démontre ni le fonctionnement du véritable contrôle serveur ni sa transaction. | Introduit |
| **Moyenne** | `src/test/e2e/achats/test-tva-bl-2612.js:133-135` | La création avec justification vérifie la table de contrôle, mais pas le journal. L’absence de journalisation à la création peut passer inaperçue. | Introduit |
| **Moyenne** | `ControleTvaBlCoherenceTest.java:79-81,115-123` | Les tests unitaires vérifient correctement les bases déjà constituées et les clés de mémoire. Ils ne couvrent pas leur alimentation SQL, les quantités PharmaML facturées distinctes des livrées, ni deux affichages concurrents de la même année. | Couverture introduite, incomplète |

## 4. Points satisfaisants à la lecture

- Calcul cumulé avant arrondi et tolérance inclusive de **100 F + 10 %**.
- Déduction des frais pour sélectionner la base de calcul.
- Prise en compte des UG et des quantités livrées non facturées dans la requête des bons existants.
- Conservation du verrou de création et de la priorité du contrôle des numéros semblables.
- Chargement séparé des anomalies après le récapitulatif principal.
- Vérification de l’année, de l’emplacement, de l’utilisateur et des dix minutes dans `MemoireRecapTva`.
- Encodage HTML des textes et des motifs dans la nouvelle grille. Je n’ai pas identifié de XSS directement exploitable dans ce rendu.
- Aucune erreur de syntaxe SQL certaine relevée à la lecture de la migration.

## Priorité de correction

1. Rendre les trois méthodes EJB appelées publiquement accessibles.
2. Aligner les quantités contrôlées sur les quantités réellement facturées et les lignes effectivement créées.
3. Journaliser également les dérogations à la création.
4. Sécuriser les accès par emplacement et les modifications concurrentes.
5. Corriger les états périmés des fenêtres et du récapitulatif.
6. Rétablir une couverture de non-régression avec le contrôle actif.

**Le défaut EJB suffit à bloquer la livraison.** Les autres constats restent à traiter indépendamment de cette correction. Aucun fichier ni aucune donnée n’a été modifié.