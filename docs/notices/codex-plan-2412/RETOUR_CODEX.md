## Relecture du plan du 24/12

Relecture statique de `git diff lot12`, changements non validés compris. Aucun fichier modifié, aucune construction, aucun test ni serveur lancé. Les fichiers et répertoires interdits n’ont pas été consultés.

**Avis : corrections nécessaires avant validation.**

### Point 5 — Colonnes d’action

Aucun défaut identifié. Les quatre en-têtes sont retirés, les `itemId` et les infobulles sont conservés ou complétés.

### Point 3 — Pastilles et historique

**Gravité moyenne — Introduit**  
`TracesFicheService.java:153-155` et `HistoriqueFiche.java:114`

La requête SQL reconnaît les modifications en lot avec `LIKE`, tandis que Java utilise `startsWith`, sensible à la casse.

Avec une collation SQL insensible à la casse, une description commençant par « modification en lot » sera classée différemment. Elle peut disparaître des deux filtres individuels et consommer une place avant la limite de 500 lignes.

Le défaut dépend de la collation et des descriptions présentes en base.

Aucun autre défaut identifié concernant les pastilles RAY/RES, le filtre vide ou le partage du filtre entre les exports et l’écran.

### Point 6 — Aide

Aucun défaut identifié. `Header.js:124` remplace bien l’alerte native par une notification non bloquante.

### Point 2 — Valeurs fixes

**Gravité moyenne — Introduit**  
`ListeReserveGrid.js:165,172,646-647`

Les champs déclarent une valeur maximale de 99 999, mais la validation utilisée pour appliquer la règle ne vérifie jamais cette borne.

Scénario : saisir un mini de 1 et un maxi de 100 000. Le champ peut signaler une erreur alors que `fixesValides()` accepte la règle et autorise sa propagation aux produits.

**Gravité moyenne — Préexistant, également applicable aux valeurs fixes**  
`ListeReserveGrid.js:711-718,814-821`

Les indicateurs de saisie manuelle sont perdus lorsque les valeurs redeviennent identiques aux valeurs initiales, car l’entrée correspondante est supprimée de `changements`.

Scénario : un produit possède initialement un maxi de 10. L’utilisateur applique une règle, puis rétablit manuellement les valeurs initiales. Une nouvelle application collective peut écraser ce choix manuel.

### Point 7 — Destinataire du support

**Gravité élevée — Introduit**  
`SupportServiceImpl.java:94-110,284-291`

`getParameterValue()` renvoie `null` aussi bien pour un paramètre absent que pour une exception de lecture en base.

Scénario : `SUPPORT_EMAIL` vaut `AUCUN`, mais sa lecture échoue temporairement. La nouvelle logique interprète cette erreur comme une adresse vide et peut envoyer la demande à l’adresse du fichier, malgré la désactivation configurée.

Il faut distinguer une lecture réussie donnant une valeur vide d’une erreur technique.

**Gravité faible — Introduit**  
`SupportServiceImpl.java:162-178,218`

Pour `notifyAutoTicket`, la valeur `AUCUN` franchit le contrôle `isBlank`. Elle est ensuite retirée de la liste des destinataires, mais le code atteint toujours `Transport.send` avec une liste vide.

Cela peut produire des erreurs de messagerie inutiles. Je n’ai pas identifié de repli automatique vers l’adresse du fichier pour les incidents.

### Point 4 — Grossistes

**Gravité élevée — Préexistant, reproduit dans la nouvelle route REST**  
`GrossisteRessource.java:193-202`  
`grossisteManagement.java:182-201`

La suppression vérifie la présence d’un utilisateur connecté, sans contrôle métier explicite du droit de suppression dans la méthode. Le bouton masqué ne constitue pas une protection serveur.

De plus, la recherche du grossiste accepte indifféremment un identifiant, un libellé ou un code. Une valeur censée désigner un identifiant inexistant peut donc correspondre à un autre grossiste actif.

**Gravité moyenne — Introduit dans ces écrans**  
`grossiste/action/add.js:2,72`  
`CommonRessource.java:549-554`  
`CommonServiceImpl.java:906-916`  
`ville/ws_data.jsp:72-94`

La recherche des villes n’est pas équivalente.

| Critère | JSP | REST |
|---|---|---|
| `search_value` | Contient le texte | Commence par le texte |
| `lg_VILLE_ID` | Pris en compte | Ignoré |
| `query` | Ignoré | Pris en compte |

Par exemple, `search_value=VILLE` peut retrouver `GRAND-VILLE` dans la JSP et l’exclure en REST.

**Gravité moyenne — Introduit**  
`grossiste/action/add.js:2-3,72,88`  
`grossiste/action/grossisteview.js:5-6`  
`configmanagement/ville/VilleManager.js:1`

Les URL des villes et des règlements restent des variables globales partagées avec d’autres écrans qui leur affectent encore des JSP.

Selon l’ordre de chargement des scripts, l’ouverture du formulaire grossiste peut donc réutiliser une URL JSP. Inversement, un autre écran peut récupérer la nouvelle URL REST.

### Tests à corriger

**Gravité élevée — Introduit**  
`test-grossistes-sans-jsp-2412.js:149-156`

Le test tente réellement de supprimer un grossiste préexistant lié à des commandes et à des articles. Si une régression autorise cette suppression, le test la détectera après avoir détruit la donnée. Le nettoyage ne restaure que les grossistes créés pour l’essai.

**Gravité moyenne — Introduit**  
`test-grossistes-sans-jsp-2412.js:110-112`

Les comparaisons des villes couvrent une recherche vide et un nom entier. Elles ne démontrent pas l’équivalence des recherches partielles ni du filtrage par identifiant. Elles peuvent réussir malgré l’écart fonctionnel relevé ci-dessus.

### Régression supplémentaire hors des six points

**Gravité élevée — Introduit par rapport à `lot12`**  
`sm_user/editfacture/action/add.js:59-65,273-280,766-770,1303-1310`

Le diff retire la protection contre les réponses AJAX arrivées dans le désordre, ainsi que plusieurs protections de visibilité des cases de sélection de facturation.

Une ancienne réponse peut de nouveau remplacer une liste plus récente. Le diff retire également une partie des tests de non-régression associés dans `test-facture-selection-2412.js`.

Je recommande de conserver les protections de `lot12` ou de séparer explicitement ce changement du plan du 24/12.

---

**Priorités avant validation** : sécuriser la désactivation des envois support, contrôler la suppression des grossistes, protéger les données préexistantes dans les tests et vérifier la régression de facturation.

Aucune fuite certaine de mot de passe, injection SQL ou fuite de connexion dans le nouveau générateur PDF n’a été établie par cette lecture statique. Les comportements d’exécution restent à confirmer conformément aux restrictions de la relecture.