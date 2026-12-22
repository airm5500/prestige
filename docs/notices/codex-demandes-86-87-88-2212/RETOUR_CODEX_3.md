## 1. `test-demande81-mouvements-1512.js`

| Ligne | Gravité | Constat et scénario |
|---|---|---|
| 114, 121 | Aucune | La clé primaire dans le `SET` est valide. La jointure impose déjà l’égalité des clés. Son affectation est redondante, mais sans danger pour une clé simple. |
| 118–122 | Aucune | `SET TIMESTAMP` encadre correctement les deux écritures, sous réserve qu’elles soient exécutées dans la même session SQL. Le déclencheur utilisant `NOW()` retrouve ainsi la date sauvegardée. |
| 120–121 | Aucune | Pour une ligne existante, aucune insertion effective. Pour une ligne manquante, l’insertion déclenche les initialisations, puis l’`UPDATE JOIN` rétablit les valeurs sauvegardées, notamment le prix moyen pondéré et les deux dates. |
| 118 | Faible | Si `dt_UPDATED` vaut `NULL`, le repli sur `UNIX_TIMESTAMP()` empêche une restauration strictement identique lorsque le déclencheur impose `NOW()`. Risque préexistant. |
| 120–121 | Moyenne, conditionnelle | Une ligne recréée peut produire deux écritures d’historique, une à l’insertion et une à la mise à jour. Si la purge repose uniquement sur une date de début du test, les écritures antidatées peuvent subsister. Le diff ne montre pas la purge, donc impossible de confirmer ce risque. |

**Bilan** — La correction du problème lié au `BEFORE INSERT` est cohérente. Aucun défaut bloquant démontré sur cette modification.

## 2. `test-recherche-client-espaces.js`

| Ligne | Gravité | Constat et scénario |
|---|---|---|
| 22–24 | Moyenne | Si aucun organisme actif n’existe, `INSERT ... SELECT ... LIMIT 1` insère zéro ligne sans erreur. Le client assuré reste sans organisme et le test peut échouer pour une raison étrangère à la recherche par nom. Vérifier explicitement la création du rattachement. |
| 20–26 | **Élevée** | Les insertions et le démarrage du navigateur précèdent le bloc de nettoyage. Si la création du rattachement, le lancement de Chromium ou `newPage()` échoue, les données déjà insérées peuvent rester en base. L’exécution suivante risque une collision sur les identifiants fixes. |
| 50–54 | **Élevée** | Si `await b.close()` échoue, les suppressions SQL ne sont jamais exécutées. Prévoir un `finally` imbriqué garantissant le nettoyage SQL indépendamment de la fermeture du navigateur. |
| 51–54 | Aucune | En fonctionnement nominal, l’ordre de suppression respecte les dépendances et le contrôle final couvre bien les trois tables. |

**Bilan** — Le rattachement à un organisme actif est pertinent. Le nettoyage complet en cas d’erreur n’est pas garanti.

## 3. `test-messages-collegues-1512.js`

| Ligne | Gravité | Constat et scénario |
|---|---|---|
| 246–247 | Faible | `LIMIT 1` sans `ORDER BY` rend le choix indéterminé si plusieurs menus actifs référencent `parametermanager`. Le menu sélectionné pourrait être inaccessible au profil utilisé. |
| 246–247 | Faible | Si aucune correspondance active n’existe, aucun contrôle explicite ne précède `ouvrirEcran`. L’échec de navigation risque de masquer l’absence de configuration. |

**Bilan** — La lecture dynamique du libellé parent est une bonne correction pour les différences entre bases.

## Avis

**Modifications demandées avant validation**, principalement pour sécuriser le nettoyage de `test-recherche-client-espaces.js`, y compris lors d’une erreur de préparation ou de fermeture du navigateur.

La restauration des mouvements me paraît correcte, avec une réserve sur la purge de l’historique, invisible dans le diff. Le changement du menu est acceptable.

Relecture effectuée exclusivement sur `git diff HEAD`, sans construction, sans test, sans accès à la base et sans modification de fichier.