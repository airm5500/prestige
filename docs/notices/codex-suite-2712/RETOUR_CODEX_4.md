## Contre-vérification du commit `01465d44b`

1. **Critique — Inventaire final — Stock machine accessible sans autorisation.**  
   `EditionsService.java:697` et `EditionsRessource.java:249-252`  
   La condition `stock || edition == TypeInventaire.FINAL` contourne le contrôle `P_SHOW_INVENTAIRE`. Un agent sans ce droit peut demander `str_NAME_FILE=final` et obtenir le stock machine ainsi que les écarts valorisés.

2. **Élevée — Inventaire des articles alertés — Faux totaux d’écart.**  
   `EditionsService.java:731` et `rp_inventaire_resultat_2.jrxml:39-44,55-57,102-105`  
   Sans autorisation, le stock initial est remplacé par le stock compté. Les totaux d’écart restent imprimés et valent systématiquement zéro. Pour un article initialement à 100 et compté à 80, le document annonce un écart nul.

3. **Élevée — Facture de vente — Calcul de TVA modifié.**  
   `EditionsService.java:187-192,309-317` et ancien `Preenregistrement.java:4925-4932`  
   L’ancien calcul tronque la TVA globale. Le nouveau arrondit le HT par taux avant déduction. Pour 1 000 F TTC à 18 %, l’ancienne TVA vaut 152 F, la nouvelle 153 F. La conservation des totaux n’est donc pas garantie.

4. **Élevée — Proforma facture — Erreur 500 sur une vente inexistante.**  
   `EditionsService.java:383-386` et `SalesStatsServiceImpl.java:2540-2544`  
   Si la vente a été supprimée entre l’affichage et l’impression, `findVenteDTOById` utilise `preenregistrement.getClient()` alors que la recherche peut retourner `null`. Le contrôle prévu dans `EditionsService` intervient trop tard.

5. **Élevée — Proforma facture — TVA nulle provoquant une erreur 500.**  
   `EditionsService.java:397` et `VenteDTO.java:41,1410`  
   `getMontantTva()` retourne un `Integer` potentiellement nul. L’appel direct à `longValue()` échoue pour une ancienne vente dont la TVA n’est pas renseignée.

6. **Moyenne — Proforma — Source du total des remises modifiée.**  
   `EditionsService.java:374` et ancien `rp_proforma.jrxml:87-88,691`  
   L’ancien modèle additionne les remises des lignes. Le nouveau reprend la remise de l’en-tête de vente. Si les lignes cumulent 500 F et que l’en-tête indique 450 F, la remise imprimée change de 50 F.

7. **Moyenne — Liste de caisse — Erreur 500 sur les dates ou heures invalides.**  
   `EditionsRessource.java:166-177`  
   Les appels à `LocalDate.parse` et `LocalTime.parse` ne sont pas protégés. Une valeur `startDate=null` transmise sous forme de chaîne, une date impossible ou une heure mal formatée interrompt l’impression.

8. **Moyenne — Liste de caisse — Erreur 500 sur une opération sans date.**  
   `EditionsService.java:451,459`  
   Le tri puis le formatage supposent que `getDateOperation()` est toujours renseigné. Une seule opération historique avec une date nulle peut empêcher l’édition de toute la période.

9. **Moyenne — Articles invendus — Erreur 500 sur un filtre inattendu.**  
   `EditionsRessource.java:203-206`  
   `MargeEnum.valueOf(stockFiltre)` reçoit directement la valeur HTTP. Une valeur vide ou inconnue déclenche une `IllegalArgumentException`. Le bouton normalise le cas nul, mais la ressource reste vulnérable aux autres valeurs.

10. **Moyenne — Inventaire filtré — Seuil d’alerte invalide.**  
    `EditionsService.java:802-804`  
    Si `KEY_MAX_VALUE_INVENTAIRE` existe avec une valeur vide, nulle ou non numérique, l’impression du filtre `ALERTE` échoue.

11. **Moyenne — Bordereaux par groupe — Ordre de classement différent.**  
    `EditionsService.java:495-502` et ancien `Stock.java:295-301`  
    Les groupes sans libellé étaient placés en dernier. Ils sont désormais renommés « Sans groupe » avant le tri alphabétique. Ils apparaissent donc avant un groupe nommé « Zenith ». L’ajout de l’identifiant comme deuxième critère modifie également l’ordre des groupes homonymes.

12. **Moyenne — Ventes dépôts — Liste et total potentiellement incomplets.**  
    `SalesStatsRessource.java:639,717,791-805`  
    L’impression utilise la limite de 20 000 ventes. Une période contenant 23 000 ventes produit un document portant sur les 20 000 premières. Un avertissement est prévu, mais le total imprimé reste partiel.

## Limites de la vérification

Analyse statique en lecture seule du commit, des anciens traitements et des modèles Jasper consultés. Je n’ai pas exécuté les impressions sur une base réelle ni contrôlé visuellement les PDF générés. La parité exhaustive des 18 modèles et l’absence de textes coupés restent donc à confirmer.

Aucun fichier modifié. Le dossier `D:/CONF/LABOREX/CONF` n’a pas été consulté.