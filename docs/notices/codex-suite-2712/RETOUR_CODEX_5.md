# Contre-vérification de la suite du 27/12

Relecture des commits `0a6604428`, `e6b3c72af`, `01465d44b`, `29023bf07`, `c99af7b8a` et `8fa2b86b2`, jusqu’à `ce25c004e`.

## 1. Défauts et différences dans les éditions PDF

1. **Élevée — Inventaire, disparition des articles sans auteur.**  
   `EditionsService.java:697-698` et `rp_fiche_inventaire_final_famille.jrxml:24-26`  
   La nouvelle requête impose systématiquement `t.str_UPDATED_ID LIKE ?5`. Même avec `%`, une valeur SQL `NULL` est exclue. Les anciens modèles famille, grossiste et alertes ne comportaient pas systématiquement cette condition.  
   **Scénario** — Un article initialement à 50, jamais compté et sans auteur, disparaît du résultat final par famille. Sa différence de stock disparaît également des totaux.

2. **Élevée — Facture de vente, incohérence entre le HT des lignes et le HT total.**  
   `EditionsService.java:192,314-316,323-329` et `rp_facture_vente_2.jrxml:64,76,82`  
   La TVA globale est désormais tronquée, mais le HT de chaque article reste arrondi indépendamment.  
   **Scénario** — Pour une seule ligne à 1 000 F TTC, TVA 18 %, la ligne affiche 847 F HT. Le récapitulatif affiche 848 F HT et 152 F de TVA. Le même document présente deux montants HT différents.  
   Le point 3 du précédent retour est donc **partiellement corrigé**.

3. **Moyenne — Inventaire par famille, articles supplémentaires sans TVA.**  
   `EditionsService.java:696` et `rp_fiche_inventaire_famille.jrxml:24-27`  
   L’ancien comptage par famille avec stock imposait une correspondance dans `t_code_tva`. Le nouveau utilise `LEFT JOIN`.  
   **Scénario** — Un article ayant un code TVA nul, avec un auteur renseigné, apparaît désormais dans le comptage alors qu’il était précédemment absent.

4. **Moyenne — Inventaire par grossiste, lignes supplémentaires désormais exclues.**  
   `EditionsService.java:697` et `rp_fiche_inventaire_grossiste.jrxml:25-29`  
   L’ancien comptage par grossiste avec stock ne vérifiait pas `bool_INVENTAIRE`. Le nouveau exige `TRUE`.  
   **Scénario** — Une ligne rattachée à l’inventaire avec `bool_INVENTAIRE = 0` était imprimée auparavant et disparaît maintenant. Cette différence peut être souhaitable fonctionnellement, mais la parité n’est pas assurée.

5. **Moyenne — Inventaires finaux et alertes, filtres supplémentaires.**  
   `EditionsService.java:697-701`, `rp_fiche_inventaire_final_famille.jrxml:24-26`, `rp_fiche_inventaire_final_grossiste.jrxml` et `rp_fiche_inventaire_alerte_famille.jrxml:22-24`  
   Ces anciens modèles n’appliquaient pas tous les filtres zone, famille et grossiste transmis par le JSP. La nouvelle requête les applique systématiquement.  
   **Scénario** — Un résultat final par famille contenant deux rayons, demandé avec un seul rayon sélectionné, imprimait auparavant les deux rayons. Il n’en imprime désormais qu’un.

6. **Moyenne — Liste des articles, différences de sélection selon le modèle.**  
   `EditionsService.java:568-597`, `sm_user/famille/ws_generate_pdf.jsp:126-154,196`, `rp_fiche_article.jrxml:22` et `rp_fiche_article_dci.jrxml:19`  
   Parmi les six anciens modèles consultés, seul `rp_fiche_article.jrxml` injecte `P_STOCK_CONDITION`. Les variantes DCI, sans emplacement et déconditionnement ne reprenaient pas ce fragment.  
   **Scénario** — Une impression DCI avec `RESERVE` pouvait contenir des articles hors réserve. Le nouveau PDF les exclut. Même différence avec un filtre de stock, rayon ou TVA associé à ces variantes.  
   Il s’agit potentiellement d’une correction fonctionnelle, mais elle modifie les lignes imprimées.

7. **Moyenne — Bordereaux, classement encore différent.**  
   `EditionsService.java:503-512` et ancien `Stock.java:295-301`  
   Le test `startsWith("Sans ")` classe également en dernier les véritables groupes dont le nom commence ainsi. Le deuxième critère sur l’identifiant est toujours présent.  
   **Scénario** — Un groupe réellement nommé « Sans frontières » passe après « Zenith ». Deux groupes homonymes restent ordonnés par identifiant avant le nom du tiers payant.  
   Le point 11 est **partiellement corrigé**.

8. **Faible — Valeurs numériques valides ignorées.**  
   `EditionsService.java:580,816` et anciens JSP articles `:69-78`, inventaire filtré `:68-71`  
   La nouvelle expression régulière limite les valeurs à neuf chiffres. L’ancien `Integer.valueOf` acceptait certaines valeurs à dix chiffres.  
   **Scénario** — Un seuil `1000000000` est remplacé par zéro dans l’inventaire filtré. Le filtre de stock des articles est simplement ignoré pour cette même valeur.

## 2. Commit `0a6604428` — Écrans

9. **Moyenne — TVA, réponses concurrentes de deux demandes de menu.**  
   `order/action/add.js:1203-1237`  
   La suppression du menu existant ne neutralise pas une requête de lecture des taux déjà en cours. Le contrôle porte uniquement sur la destruction de l’écran et la présence de la cellule dans le document.  
   **Scénario** — L’utilisateur clique sur la TVA du produit A, puis sur celle du produit B. La réponse B arrive avant A. La réponse tardive A peut rouvrir un menu sur le premier article et remplacer la référence au menu B.

10. **Moyenne — Constats, recherche en cours invalidée dès la demande d’ouverture.**  
    `ConstatsLivraison.js:167-169,234-240,268-271,313-330`  
    `nouvelleSaisie()` remet immédiatement le compteur des recherches à zéro, avant de savoir si l’ouverture demandée réussira.  
    **Scénario** — L’utilisateur scanne un produit, demande l’ouverture d’un ancien constat, puis cette ouverture échoue. La saisie précédente reste affichée, mais la réponse du produit scanné est ignorée. L’enregistrement peut alors se faire sans ce produit.  
    La disparition du blocage des recherches est obtenue au prix de cette perte possible.

## 3. Tests et nettoyage des données

11. **Élevée — Test TVA, suppression de données étrangères au scénario.**  
    `test-tva-saisie-commande-2712.js:27-31,88-91`  
    Le nettoyage supprime les journaux récents des quatre articles, les commandes vides récentes du même utilisateur et les associations grossistes récentes de ces articles. Les suppressions ne sont pas limitées aux identifiants créés par le test.  
    **Scénario** — Pendant le test, un autre poste modifie l’un des articles ou commence une commande vide avec le même compte. Sa trace ou sa commande peut être supprimée.

12. **Élevée — Test des écrans, restauration intégrale de l’officine.**  
    `test-ecrans-suite-2712.js:31,175-176`  
    Le test sauvegarde toute la table `t_officine`, puis exécute `REPLACE INTO t_officine SELECT * FROM zze2e_officine`, avec les contrôles de clés étrangères désactivés.  
    **Scénario** — Une modification de l’adresse, du téléphone ou des coordonnées bancaires effectuée pendant le parcours est écrasée au nettoyage, même si la partie du test concernant l’officine n’a pas été demandée.

13. **Élevée — Nettoyage commun, mouvements de caisse et journaux concurrents.**  
    `audits/commun.js:222-237`, appelé notamment par `test-code-mobile-suite-2712.js:124`, `test-ecrans-suite-2712.js:179` et `test-tva-saisie-commande-2712.js:92`  
    Les exclusions protègent certaines ventes étrangères, mais les mouvements manuels et les événements du même compte restent sélectionnés principalement par date.  
    **Scénario** — Une sortie de caisse manuelle indépendante, enregistrée avec le compte de test pendant l’exécution, peut être supprimée avec ses règlements et transactions.

14. **Moyenne — Comparaison PDF, réussite possible sans comparaison.**  
    `test-comparaison-editions-2712.js:83-88,144-146`  
    Si l’ancien PDF échoue, le test écrit une note puis abandonne la comparaison sans enregistrer d’échec. Les types d’inventaire sans échantillon sont également ignorés.  
    **Scénario** — Le nouveau PDF réserve contient vingt lignes au lieu de cinquante. Si l’ancien modèle ne produit aucun PDF, le contrôle de parité peut rester vert.

15. **Moyenne — Comparaison PDF, lignes légitimes ignorées.**  
    `test-comparaison-editions-2712.js:105,116-118`  
    L’expression `BRUIT` contient notamment `R\.?C` et `C\.?C`, sans délimitation de mot. Elle s’applique à la ligne entière, même lorsqu’un CIP a été reconnu.  
    **Scénario** — Une ligne contenant « PARACETAMOL ACCORD » est ignorée à cause de `CC`. Sa disparition du nouveau document peut passer inaperçue.

16. **Moyenne — Comparaison PDF, montants erronés acceptés.**  
    `test-comparaison-editions-2712.js:159-168`  
    La comparaison accepte certaines sous-chaînes numériques et recherche les totaux dans tout le texte du nouveau document. Elle accepte également la disparition du signe négatif pour les totaux.  
    **Scénario** — Un ancien total de −1 500 F remplacé par +1 500 F peut être accepté. Un montant de 123 F peut être considéré comme présent dans 1 234 F.

17. **Moyenne — Tests insuffisants pour les différences de requêtes.**  
    `test-comparaison-editions-2712.js:72-93`  
    Toutes les variantes articles proposées ont `lg_DCI_ID` vide. Les inventaires ordinaires sont demandés sans filtres d’auteur, de famille, de grossiste ou de zone.  
    **Scénario** — Une régression concernant uniquement les articles DCI en réserve ou un inventaire final filtré par grossiste ne sera jamais exercée.

18. **Moyenne — Test TVA, fermeture de l’écran insuffisamment vérifiée.**  
    `test-tva-saisie-commande-2712.js:76-82`  
    Le test vérifie la correction en base, le nombre de traces et les erreurs JavaScript. Il ne vérifie ni la destruction effective de l’ancien écran avant la réponse, ni l’absence de modification d’une nouvelle grille de commande.  
    **Scénario** — Un ancien rappel AJAX modifie silencieusement une autre grille portant le même identifiant. Les trois assertions actuelles peuvent réussir.

19. **Moyenne — Tests des constats, réponses tardives sans preuve de réception.**  
    `test-ecrans-suite-2712.js:131-144`  
    Les scénarios utilisent des délais fixes sans vérifier que la requête interceptée a effectivement répondu avant l’assertion.  
    **Scénario** — Une ouverture retardée de trois secondes prend finalement cinq secondes. Le contrôle effectué après 4,5 secondes réussit, puis la réponse fautive remplace le constat après l’assertion.

20. **Moyenne — Nettoyage des constats par référence non unique.**  
    `test-ecrans-suite-2712.js:119,138,177-178` et `audits/commun.js:21`  
    La marque `ZZAUDIT` est fixe. Le deuxième constat est supprimé par référence de BL, et le premier est retrouvé par cette même logique de référence.  
    **Scénario** — Deux exécutions simultanées ou un précédent essai interrompu possèdent `ZZAUDITBL2`. Le nettoyage peut supprimer leurs constats et leurs lignes.

21. **Faible — Test mobile, code nul insuffisamment contrôlé.**  
    `test-code-mobile-suite-2712.js:67`  
    L’assertion recherche seulement quatre caractères alphanumériques en fin de chaîne après suppression de `null`. Elle ne vérifie pas séparément la valeur de chaque règlement.  
    **Scénario** — Un code enregistré à tort sur la première part et une dernière part sans code peuvent satisfaire l’assertion.

## 4. Bilan des points de `RETOUR_CODEX_4.md`

| Point | Verdict | Référence |
|---|---|---|
| 2 — Faux totaux d’écart | Corrigé | `rp_inventaire_resultat_2.jrxml:55-57,102-105` |
| 3 — TVA facture | Partiel, incohérence HT restante | `EditionsService.java:192,316,328` |
| 4 — Vente inexistante | Corrigé pour le cas signalé | `EditionsService.java:388-392` |
| 5 — TVA nulle | Corrigé | `EditionsService.java:403` |
| 7 — Dates et heures invalides | Corrigé par valeurs de repli | `EditionsRessource.java:69-82,167-176` |
| 8 — Opération sans date | Corrigé dans le tri et le formatage | `EditionsService.java:457-465` |
| 9 — Filtre invendus inconnu | Corrigé | `EditionsRessource.java:206-215` |
| 10 — Seuil invalide | Corrigé, limite numérique résiduelle | `EditionsService.java:814-816` |
| 11 — Classement des groupes | Partiel | `EditionsService.java:503-512` |

Les points 1, 6 et 12 sont laissés de côté conformément aux consignes.

Pour `inventaireFiltre`, les conditions de sélection des deux anciens JRXML correspondent à la nouvelle requête pour les valeurs usuelles. Aucun autre écart de sélection identifié sur cette variante. Aucun défaut fonctionnel identifié dans les changements de couleurs du commit `e6b3c72af` par lecture statique.

**Limites de la vérification** — Analyse en lecture seule des sources, JSP, tests et JRXML de `D:/CONF/LABOREX/REPORTS`. Les tests et les impressions n’ont pas été exécutés. Les scénarios décrits sont déduits du code et restent à reproduire sur une base isolée.

Aucun fichier modifié. Le dossier `D:/CONF/LABOREX/CONF` n’a pas été consulté.