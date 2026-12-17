# Contre-vérification Codex — Gels du poste SERVEUR de Sanwi

**Verdict : les nombres de gels publiés sont confirmés. La conclusion catégorique « pas de régression » ne l'est pas.**

L'essai constitue une comparaison utile des deux versions. Il ne reproduit pas le phénomène massif observé à Sanwi. Il ne permet cependant pas d'exclure une régression dépendante des conditions matérielles, ni d'attribuer avec certitude les gels observés à d'autres programmes.

Vérification effectuée sur la branche `PRES-/gels-serveur-sanwi-1612`, commit `bfd01e40b`, en lecture seule. Aucun fichier créé ou modifié. Les calculs ont été refaits directement en mémoire depuis les JSON, CSV et fichiers de PID, indépendamment du programme d'analyse.

Le différentiel avec `e4620e54c` contient uniquement les quatre scripts d'essai et le compte rendu. Aucun changement du code applicatif.

## 1. Sonde de mesure des gels

**Gravité : à corriger.**

Fichier `src/test/e2e/gels-serveur/essai-gels-serveur-1612.js`, lignes 69-88, 98 et 283-297.

### Ce qui est correct

- La sonde est installée avant les scripts applicatifs avec `addInitScript`.
- Le battement est programmé toutes les 10 ms.
- La durée est mesurée avec `performance.now()`.
- Les intervalles supérieurs à 60 ms sont enregistrés lorsque la page est visible.
- La même instrumentation est employée pour les deux versions.
- Une seconde mesure par `requestAnimationFrame` fournit un indicateur complémentaire.

### Limites

**La sonde mesure un retard d'exécution du minuteur.** Ce retard peut provenir d'une tâche JavaScript, du ramasse-miettes, du navigateur, d'une suspension du processus ou de l'ordonnanceur Windows. Il ne prouve pas à lui seul que le fil principal a été intégralement arrêté pendant toute la durée enregistrée.

Aux lignes 74-75, la durée enregistrée est `Math.round(e - 10)`. Le seuil de 1 050 ms appliqué ensuite correspond donc à un intervalle brut d'environ 1 060 ms. Un intervalle brut de 1 055 ms sera enregistré à 1 045 ms et écarté.

La visibilité est vérifiée uniquement à la reprise du minuteur. Une page masquée puis redevenue visible peut produire un faux positif. Inversement, un blocage commencé alors que la page était visible peut être écarté si elle est masquée à la reprise.

Le compteur `cacheMs` ne comptabilise que les intervalles supérieurs à 60 ms terminés en arrière-plan. Sa valeur nulle ne garantit donc pas une visibilité permanente. La dernière lecture, lignes 333-334, ne réintègre d'ailleurs pas `s.cache`.

Enfin, le délai de frappe des lignes 81-85 s'arrête au rappel `requestAnimationFrame`, avant la confirmation de l'affichage physique. Une touche dont la distribution est retardée peut également être imparfaitement représentée.

**Essai de preuve proposé.** Injecter des blocages contrôlés de 500, 1 045, 1 055, 1 065 et 1 500 ms. Répéter avec changement de visibilité, forte concurrence CPU et suspension du navigateur. Comparer les résultats à une trace Firefox Profiler et aux intervalles entre images.

## 2. Chemin réel de la vendeuse et comparabilité

**Gravité : mineur pour le parcours, à corriger pour l'affirmation d'une comparaison strictement identique.**

Fichier `essai-gels-serveur-1612.js`, lignes 187-255 et 318-329.

Le scénario emprunte effectivement le chemin utilisateur de l'écran.

| Étape | Lignes | Vérification |
|---|---:|---|
| Saisie du CIP au clavier | 192-198 | Conforme |
| Entrée et arrivée dans la quantité | 200-202 | Conforme |
| Saisie de quantité et Entrée | 204-215 | Conforme |
| Entrée sur Produit vide pour le net | 219-234 | Conforme |
| Saisie du montant reçu | 235-240 | Conforme |
| Entrée de clôture | 241-244 | Conforme |
| Refus du ticket | 245-250 | Conforme |
| Contrôle de la grille vidée | 251-254 | Conforme |
| Pause entre clients | 329 | Conforme |

Les consultations du contrôleur ExtJS servent principalement à observer l'état de l'écran et à déterminer le montant à saisir. Les opérations métier sont déclenchées au clavier.

La cadence et les formules de sélection des produits, quantités et nombres de lignes sont communes aux deux versions. Les données de la série 1 et des trois passages disponibles de la série 3 ne contiennent aucune anomalie vendeuse enregistrée.

### Réserves

- La durée est fixe. Le nombre de ventes et la chronologie des opérations diffèrent donc entre les passages.
- L'attente qu'une seule proposition soit complètement chargée avant Entrée, lignes 196-200, élimine certaines interactions rapides susceptibles de déclencher un défaut.
- Les reprises automatiques, lignes 227-231 et 321-325, peuvent masquer des difficultés du parcours.
- Le contrôle final accepte jusqu'à environ 10 % d'exceptions, ligne 337.
- Le passage 4 de la série 2 contient effectivement une exception sur la vente 66, malgré son bilan `9/9 OK` (`serie2/p4-nouveau.log`, lignes 6-11).
- La durée dite « serveur », ligne 185, est une durée de requête vue depuis le navigateur. Elle comprend également des composantes de transport et de réception.

**Essai de preuve proposé.** Rejouer une liste déterminée de ventes et de quantités identique sur les deux versions, vérifier les CIP et les montants réellement enregistrés, et ajouter une variante où Entrée est pressée immédiatement après la dernière touche. Exiger zéro exception pour qualifier un passage de référence.

## 3. Charge du comptable

**Gravité : à corriger.**

Fichiers `essai-gels-serveur-1612.js`, lignes 94-109, 126-177 et 303-316, et `lancer-passages.sh`, lignes 79-83.

Les deux navigateurs utilisent la même variable `BASE`. Les JSON de la série 1 confirment le même point d'entrée local sur le port 17090. Le PID Java est recherché sur ce port.

Le comptable utilise bien les écrans applicatifs.

- Liste annuelle des ventes et trois pages suivantes, lignes 136-148.
- Réserve, saisie lettre par lettre avec 900 ms de pause, lignes 149-164.
- Balance annuelle, lignes 165-175.

L'utilisation du même Payara est suffisamment étayée. L'utilisation de la même base applicative est cohérente avec ce montage, mais son identité effective n'est pas enregistrée dans les résultats de chaque navigateur.

### Différences avec le compte rendu

Recalcul des actions depuis les champs `comptable` des six JSON de la série 1, ligne 1 de chaque fichier.

| Passage | Balances annuelles | Recherches réserve | Appels réserve |
|---|---:|---:|---:|
| 1 ancien | 6 | 66 | 197 |
| 2 nouveau | 7 | 70 | 210 |
| 3 nouveau | 7 | 70 | 210 |
| 4 ancien | 7 | 71 | 213 |
| 5 ancien | 7 | 71 | 213 |
| 6 nouveau | 7 | 72 | 216 |

Le compte rendu, lignes 30-32, généralise abusivement les valeurs de sept balances, 70 recherches et 210 appels à chaque passage.

Le premier chargement annuel enregistré retourne entre 198 184 et 198 187 ventes selon le passage, et non systématiquement 198 167.

Les mots par défaut comportent cinq caractères, ligne 67. Les résultats correspondent généralement à trois appels par mot. La formulation « un appel à chaque frappe » doit donc être précisée. Le compteur des lignes 154-162 compte les réponses correspondant à l'URL, sans associer chaque réponse à une touche particulière.

Enfin, le Chromium du comptable fonctionne sur la machine du laboratoire. À Sanwi, le comptable travaille depuis un autre poste. Cette différence modifie la concurrence locale pour le processeur et la mémoire.

**Essai de preuve proposé.** Placer le comptable sur un second poste, conserver le même domaine Payara et relever les paramètres des requêtes, les dates, les statuts HTTP, les recherches successives et l'identité de la base effectivement utilisée. Comparer les cadences aux traces de Sanwi.

## 4. Analyse et recalcul indépendant

**Gravité : mineur pour les calculs de gels, à corriger pour certaines interprétations statistiques.**

Fichier `src/test/e2e/gels-serveur/analyse-gels-serveur.js`, lignes 18-24, 26-57, 60-77, 83-95 et 108-120.

### 4.1 Méthode vérifiée

J'ai recalculé les résultats selon les règles suivantes.

- Témoin compris entre `phases.temoin[0] + 60000` inclus et `phases.temoin[1]` exclu.
- Comptable compris entre les deux bornes enregistrées dans `phases.comptable`, fin exclue.
- Gel compté lorsque l'horodatage enregistré appartient à la phase et que la durée atteint au moins 1 050 ms.
- Opération attribuée à la phase de sa fin.
- Relevés système regroupés par horodatage.
- Java du domaine identifié par le fichier `-pid-java.txt`.
- Navigateurs identifiés par les listes de PID du JSON.

Le CSV sert à rapprocher les événements du fonctionnement de la machine. Il ne fournit pas une seconde mesure indépendante des gels du navigateur.

### 4.2 Série 1 — recalcul par passage

Sources `serie1/p1-ancien.json` à `serie1/p6-nouveau.json`, ligne 1 de chaque fichier, et CSV correspondants.

| Passage | Version | Gels témoin | Gels comptable | Ventes témoin | Ventes comptable |
|---|---|---:|---:|---:|---:|
| 1 | Ancienne | 0 | 0 | 18 | 46 |
| 2 | Nouvelle | 0 | 0 | 19 | 48 |
| 3 | Nouvelle | 0 | **1** | 18 | 46 |
| 4 | Ancienne | 0 | 0 | 17 | 43 |
| 5 | Ancienne | 0 | 0 | 20 | 48 |
| 6 | Nouvelle | 0 | 0 | 18 | 46 |

### 4.3 Série 1 — synthèse indépendante

| Version | Phase | Minutes | Ventes | Gels ≥ 1 050 ms |
|---|---|---:|---:|---:|
| Ancienne | Témoin | 12,0 | 55 | **0** |
| Ancienne | Comptable | 30,1 | 137 | **0** |
| Nouvelle | Témoin | 12,0 | 55 | **0** |
| Nouvelle | Comptable | 30,4 | 140 | **1** |

**Résultats conformes au tableau du compte rendu, lignes 43-46 et 56-67.**

Le gel unique mesure exactement **1 285 ms** dans le JSON.

### 4.4 Série 3 — recalcul indépendant

Sources `serie3/p1-nouveau.json`, `p2-ancien.json`, `p3-ancien.json`, ligne 1 de chaque fichier.

| Passage | Version | Gels témoin | Gels comptable | Ventes témoin | Ventes comptable |
|---|---|---:|---:|---:|---:|
| 1 | Nouvelle | 0 | 0 | 20 | 47 |
| 2 | Ancienne | 0 | 0 | 18 | 46 |
| 3 | Ancienne | 0 | 0 | 18 | 46 |

| Version | Phase | Minutes | Ventes | Gels ≥ 1 050 ms |
|---|---|---:|---:|---:|
| Ancienne | Témoin | 8,0 | 36 | **0** |
| Ancienne | Comptable | 20,0 | 92 | **0** |
| Nouvelle | Témoin | 4,0 | 20 | **0** |
| Nouvelle | Comptable | 10,0 | 47 | **0** |

Les résultats sont conformes aux lignes 113-115 du compte rendu.

**La série 3 est incomplète dans les données disponibles.** Aucun JSON du passage 4 n'est présent. Le compte rendu contient encore le marqueur `<!-- SERIE3-P4 -->`, ligne 116. Le journal, ligne 16, s'arrête sur une attente de campagne.

L'ancienne version dispose donc de deux passages contre un seul pour la nouvelle dans cette série.

### 4.5 Déciles

La fonction `q`, ligne 20, sélectionne l'élément d'indice `floor(x × n)` dans le tableau trié.

Les déciles d'ajout, de net et de frappe recalculés correspondent aux résultats publiés.

En phase comptable de la série 1 :

| Version | Frappe d9 | Ajout d9 | Net d9 |
|---|---:|---:|---:|
| Ancienne | 24 ms | 465 ms | 193 ms |
| Nouvelle | 6 ms | 552 ms | 196 ms |

La synthèse utilise la médiane des déciles des passages. Ce calcul est reproductible. Il ne correspond pas au décile de toutes les opérations regroupées.

Avec deux passages, la fonction de médiane retient la valeur supérieure au lieu de la moyenne des deux valeurs centrales. Cette convention mérite d'être explicitée.

### 4.6 PID et relevés aberrants

L'attribution du PID Payara est cohérente sur les passages vérifiés. Le processus du domaine est présent dans tous les échantillons des phases analysées.

En revanche, l'attribution des navigateurs repose sur la différence des listes de processus avant et après lancement (`essai-gels-serveur-1612.js`, lignes 90-92, 282-287 et 308-311). Elle peut manquer un processus créé ultérieurement ou retenir un processus étranger apparu simultanément.

La catégorie `javaAutres`, ligne 37 de l'analyse, regroupe **tous les autres processus Java**. Leur désignation comme « autres Payara » dans les tableaux est trop précise. Ils peuvent également appartenir à Maven ou à un autre programme Java.

Le rejet des valeurs CPU supérieures à 1 600 %, lignes 46-49, est effectivement appliqué après agrégation par catégorie et par instant.

J'ai retrouvé notamment les anomalies suivantes.

| Série | Passage | Catégorie | Valeur brute |
|---|---:|---|---:|
| 1 | 5 | Firefox | 62 142 % |
| 2 | 1 | Firefox | 74 350 % |
| 2 | 2 | Firefox | 103 959 % |
| 2 | 3 | Firefox | 150 494 % |
| 2 | 4 | Autres Java | 121 548 % |
| 3 | 1 | Autres Java | 6 231 % |
| 3 | 3 | Firefox | 88 659 % |

Sources CSV correspondantes, blocs commençant respectivement aux lignes 7904, 23005, 14083, 19799, 19861, 9931 et 12772.

Le filtrage est justifié pour ces valeurs physiquement impossibles. Il ne s'applique cependant pas au calcul global de la machine, et la limite de seize processeurs logiques est codée en dur.

**Essai de preuve proposé.** Construire un jeu synthétique avec événements aux bornes des phases, durées de 1 049, 1 050 et 1 051 ms, PID apparaissant en cours de passage et compteurs CPU de 1 600 et 1 601 %. Vérifier automatiquement les résultats attendus et le nombre d'échantillons exclus.

## 5. Conclusion sur la régression et attribution des gels

**Gravité : bloquant pour la conclusion catégorique du compte rendu.**

### 5.1 Gel isolé de la série 1, passage 3

Le fichier `serie1/p3-nouveau.json`, ligne 1, contient l'événement suivant.

- Horodatage Unix : `1797454125349`.
- Heure UTC : **20:48:45.349**, le 16 décembre 2026.
- Durée enregistrée : **1 285 ms**.

Le compte rendu indique 20:48:48 à la ligne 98. Cet horaire correspond au relevé suivant la disparition du processus.

Rapprochement avec `serie1/p3-nouveau-systeme.csv` :

| Heure UTC | Autre Java | Mémoire privée | Mémoire disponible |
|---|---|---:|---:|
| 20:48:42.635 | PID 34148 | 2 030 Mo | 5 442 Mo |
| 20:48:45.751 | PID 34148 | 2 030 Mo | 5 438 Mo |
| 20:48:48.874 | PID 34148 absent, PID 28324 présent | 92 Mo pour le nouveau PID | 7 555 Mo |

Sources : blocs CSV lignes 12107-12186, 12187-12266 et 12267-12346, notamment lignes 12257, 12265, 12335 et 12343.

Le Payara de l'essai était le PID 8228 (`serie1/p3-nouveau-pid-java.txt`, ligne 1).

**Constat déterminant : le PID 34148 est encore présent 402 ms après l'horodatage de reprise du gel.** Sa disparition est constatée au relevé suivant.

Le rapprochement temporel est intéressant. Une activité préparatoire à l'arrêt pourrait avoir contribué au phénomène. Mais les données ne démontrent ni l'identité `domain7`, ni l'instant exact du début de l'arrêt, ni son lien causal avec le gel.

La mémoire disponible augmente de 2 117 Mo entre les deux derniers relevés. Cette observation est cohérente avec la disparition d'un processus volumineux.

La sonde d'images enregistre également un intervalle de 866 ms à 20:48:45.324, ce qui confirme une perturbation de l'affichage sans reproduire exactement les 1 285 ms du minuteur.

**Conclusion : conserver ce gel dans le résultat de la nouvelle version.** Son origine externe reste une hypothèse.

### 5.2 Série 2, passage 4

Le fichier `serie2/p4-nouveau.json`, ligne 1, confirme cinq gels.

| Heure UTC de reprise | Phase | Durée | Autres Java au relevé proche | CPU machine |
|---|---|---:|---:|---:|
| 00:49:04.427 | Témoin | 1 804 ms | 21 % | 81,6 % |
| 00:50:05.666 | Comptable | 3 700 ms | 634 % | 81,8 % |
| 00:50:31.243 | Comptable | 1 485 ms | 991 % | 88,8 % |
| 00:50:36.101 | Comptable | 1 613 ms | 1 265 % | 99,0 % |
| 00:53:00.083 | Comptable | 2 055 ms | 1 034 % | 92,9 % |

Sources `serie2/p4-nouveau-systeme.csv`, blocs commençant aux lignes 6824, 8412, 9052, 9132 et 12765.

Les moyennes recalculées des autres Java, après rejet de la valeur aberrante, sont de 108 % au témoin et d'environ 263 % avec le comptable. Elles confirment les ordres de grandeur publiés.

Le passage est effectivement perturbé par une forte activité extérieure. La simultanéité est particulièrement convaincante pour les trois gels de 00:50 et celui de 00:53.

En revanche :

- Le gel témoin survient avec une forte charge globale, mais peu d'activité des autres Java au relevé le plus proche.
- Les compteurs ne donnent pas les lignes de commande des processus. Ils ne permettent pas d'identifier directement Maven, un domaine Payara ou une session particulière.
- Le relevé filtre les processus suivis (`releve-systeme.ps1`, ligne 11). Il ne mesure pas directement l'antivirus ni TeamViewer.
- Les intervalles réels entre relevés sont souvent proches de trois secondes. Le délai de deux secondes s'ajoute au coût des interrogations WMI, lignes 15-25.
- Le passage comporte une exception vendeuse et 224 ms comptabilisés en arrière-plan (`serie2/p4-nouveau.log`, lignes 6-8).

La série 3 réduit le risque de perturbation au démarrage. Elle ne garantit pas que la machine reste calme pendant tout le passage. Son deuxième passage atteint notamment 86,6 % de CPU machine.

**Conclusion : la concurrence machine est une explication plausible et bien étayée pour plusieurs gels. Son rôle causal exclusif n'est pas démontré.**

### 5.3 Peut-on conclure à une absence de régression ?

Non, avec la portée donnée aux lignes 15-20, 34-35 et 138-143 du compte rendu.

Les résultats soutiennent les constats suivants :

- Le laboratoire ne reproduit pas les centaines de gels observées à Sanwi.
- Dans les séries 1 et 3 disponibles, l'ancienne version présente zéro gel et la nouvelle un gel.
- La frappe mesurée est sensiblement plus rapide dans la nouvelle version.
- La charge du comptable ne provoque pas de dégradation massive et systématique sur cette machine.

Plusieurs éléments empêchent d'aller plus loin.

**La version exacte du 14 décembre n'est pas directement testée.** La nouvelle version `e4620e54c` intègre des modifications supplémentaires par rapport à `1627b170a`, comme le précise le compte rendu lui-même, ligne 161.

**L'exposition demeure courte.** Environ trente minutes par version avec comptable dans la série principale ne suffisent pas à exclure un phénomène rare ou conditionné par un environnement particulier.

**Les résultats défavorables concernent uniquement la nouvelle version.** Cela ne prouve pas une régression, mais interdit d'écarter ces observations sans démonstration indépendante.

**Le temps d'ajout mérite une vérification complémentaire.** Le d9 passe de 465 à 552 ms en phase comptable, soit environ +19 %. Au témoin, il passe de 431 à 553 ms, soit environ +28 %. La dispersion entre passages empêche une attribution certaine à la version.

**Essai de preuve proposé.** Comparer les trois commits `d1c9f22f4`, `1627b170a` et `e4620e54c`, dans un ordre équilibré, avec plusieurs répétitions et une concurrence extérieure contrôlée. Reproduire volontairement l'arrêt d'un autre domaine pendant chacune des versions et capturer simultanément le profil Firefox et les événements de processus Windows. Prévoir avant l'essai une règle commune d'exclusion des passages perturbés.

## 6. Sécurité et réversibilité des essais

**Gravité : bloquant avant de considérer le dispositif comme garantissant l'absence d'envoi réel.**

### 6.1 SMS, mails, campagnes, rappels et impression

Fichier `essai-gels-serveur-1612.js`, lignes 267-275.

Les sept paramètres d'envoi sont effectivement positionnés à zéro. Le script interroge ensuite la base pour rechercher les valeurs encore actives.

L'impression est traitée différemment. `KEY_IMPRIMER_TICKET_CAISSE` est mis à **1** afin de provoquer la question d'impression, puis le scénario répond Non, ligne 247. Le compte rendu décrit correctement cette particularité, lignes 217-220.

**Défaut important : le contrôle de sécurité n'interrompt pas l'essai en cas d'échec.**

Dans `src/test/e2e/audits/commun.js`, lignes 49-56, `ok()` enregistre simplement un résultat PASS ou FAIL. Il ne lance aucune exception.

Un contrôle négatif sur les paramètres d'envoi n'empêche donc pas la création des produits et le démarrage des ventes.

Le paramètre d'impression n'est pas relu explicitement après modification. Le script ne vérifie pas non plus que la fenêtre de confirmation est apparue pour chaque vente.

Les treize journaux disponibles rapportent des contrôles réussis. Ils ne constituent pas une preuve indépendante de l'absence de SMS, mail ou impression effective.

**Essai de preuve proposé.** Sur une base isolée avec services d'envoi simulés et imprimante virtuelle, forcer l'échec d'un changement de paramètre. Vérifier que l'essai s'arrête avant toute vente et qu'aucun appel sortant ni travail d'impression n'est produit.

### 6.2 Nettoyage et restauration

Fichiers :

- `essai-gels-serveur-1612.js`, lignes 343-349.
- `src/test/e2e/audits/commun.js`, lignes 87-95, 145-147, 198-202, 261-274 et 425.

Les valeurs initiales des paramètres sont sauvegardées. Leur restauration est réalisée en ordre inverse. Les ventes identifiées comme appartenant à l'essai sont supprimées et les stocks sont contrôlés.

Les **treize journaux disponibles** indiquent un nettoyage réussi avec zéro vente restante. Exemple `serie1/p3-nouveau.log`, ligne 8, et `serie2/p4-nouveau.log`, ligne 9.

Deux limites restent présentes.

- Le contrôle final des lignes 268-274 de `audits/commun.js` ne relit pas les valeurs restaurées des paramètres, malgré son libellé.
- Un arrêt brutal du processus ne garantit pas l'exécution de `finally` ou du gestionnaire de sortie.

L'affinité Payara est également remise à `0xFFFF`, ligne 347, sans sauvegarde de son masque initial.

**Essai de preuve proposé.** Comparer les paramètres, stocks, ventes et masque d'affinité avant et après une exécution normale, une exception applicative et une interruption forcée. Vérifier séparément la procédure de récupération après interruption.

### 6.3 Secrets et adresses réseau

**Gravité : à corriger.**

Le fichier `essai-gels-serveur-1612.js`, ligne 103, contient un mot de passe de compte d'essai en clair.

Même si ce compte est exclusivement destiné aux essais, il faut confirmer son caractère fictif et son absence de réutilisation. Il serait préférable de fournir cette valeur par la configuration d'essai.

Je n'ai relevé aucune adresse réseau distante d'officine dans les cinq fichiers ajoutés. Les URL utilisées sont locales, notamment `essai-gels-serveur-1612.js`, lignes 34 et 94, et `lancer-passages.sh`, lignes 35 et 82.

**Essai de preuve proposé.** Contrôler le différentiel Git avec un détecteur de secrets et vérifier que les identifiants du compte d'essai ne donnent accès qu'à l'environnement isolé prévu.

### 6.4 Verrou par passage

**Gravité : à corriger pour la gestion des échecs.**

Le lanceur respecte bien le principe du verrou individuel.

- Attente des campagnes hors verrou, `lancer-passages.sh`, lignes 47-53 et 95.
- Appel de `avec-verrou.sh` pour chaque passage, ligne 96.
- Exécution du déploiement et de la mesure dans le passage verrouillé, lignes 55-86.
- Acquisition du verrou de domaine par création du répertoire dans `D:/projet/p3/avec-verrou.sh`, ligne 16.

Le verrou protège le domaine utilisé. Il ne réserve pas l'ensemble des ressources de la machine et n'empêche pas toutes les sessions concurrentes de démarrer.

Le lanceur présente deux défauts supplémentaires :

- Il termine le passage par `exit 0`, ligne 86, indépendamment du résultat de Node.
- Il considère un passage déjà fait dès que son JSON existe, ligne 94, alors que ce JSON est écrit progressivement pendant l'essai, ligne 328 du script vendeur.

Une interruption pourrait donc laisser un passage incomplet considéré comme terminé lors de la reprise.

**Essai de preuve proposé.** Lancer deux demandes concurrentes sur le même domaine, vérifier leur sérialisation, puis interrompre un passage après sa première sauvegarde JSON. Le lancement suivant doit détecter son caractère incomplet et le rejouer.

## Conclusion proposée pour le compte rendu

> Sur la machine du laboratoire, les essais comparatifs des versions `d1c9f22f4` et `e4620e54c` ne reproduisent pas les gels massifs observés à Sanwi. Dans la série principale, aucun gel d'au moins 1 050 ms n'est relevé avec l'ancienne version et un gel de 1 285 ms est relevé avec la nouvelle. Les trois passages disponibles de la série 3 ne présentent aucun gel.
>
> Les relevés système montrent une concomitance entre plusieurs gels et une forte activité extérieure. Ils ne permettent pas d'en établir définitivement la cause.
>
> Aucune régression massive et systématique n'a été mise en évidence dans les conditions testées. Une régression propre à la version exacte du 14 décembre ou dépendante de l'environnement de Sanwi reste à vérifier.

**Avis final : conserver les mesures, corriger la portée des conclusions, compléter la série 3 et rendre les contrôles de sécurité bloquants avant le prochain essai.**