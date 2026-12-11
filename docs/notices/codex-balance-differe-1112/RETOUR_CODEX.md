# Contre-vérification du PDF de la balance vente caisse

Commit relu `298855f57170cdb4cb8c39562a85bcf3abe946a5`, en tête de `PRES-/balance-differe-1112`. La demande du 11/12 est satisfaite dans les données d’édition et le gabarit. Revue statique, sans exécution des tests ni génération de PDF.

## 1. Construction des lignes

**Constat.** Lorsque les deux objets sont présents, le montant de TOTAL CAISSE reste en `c1`, et le libellé et le montant du différé occupent `c3` et `c4` sur cette même ligne. Sans objet `totalCaisse`, le différé conserve sa propre ligne et son montant en `c1`. Sans objet `differeClientCredit`, les deux cellules de droite restent vides sur TOTAL CAISSE. Si les deux objets manquent, aucune de ces deux lignes n’est ajoutée. La ventilation courante produit les deux objets, y compris un différé de zéro, qui reste affiché. Les branches sont exclusives et le diff du commit préserve les autres ajouts de lignes et leur ordre.

**Gravité et origine.** Aucun défaut constaté. Le regroupement est introduit par le commit et les cas d’absence conservent le comportement antérieur.

**Preuve.** `src/main/java/rest/service/impl/EditionBalance.java:103`, `src/main/java/rest/service/impl/EditionBalance.java:110` à `:121`, `src/main/java/rest/service/impl/VentilationBalance.java:148` et `:153`.

## 2. Affichage et lisibilité dans JasperReports

**Constat.** L’ordre de section 2 produit une clé commençant par `02|`. Le gabarit désactive alors les champs génériques et active les champs du RÉSUMÉ. Les deux cellules du différé partagent la même hauteur et la même position verticale que TOTAL CAISSE. Elles héritent aussi du style `ligne`, dont la condition `total` impose le gras et le fond bleu clair `#DCE8F5`. Le contraste du texte sombre sur ce fond est favorable. À 8 points, la largeur de 180 points paraît suffisante pour le libellé et la cellule de 60 points aligne le montant à droite. La lisibilité effective reste à confirmer sur un PDF rendu.

**Gravité et origine.** Aucun défaut de gabarit constaté. Le style et les dimensions sont antérieurs. Leur application au différé est introduite par le déplacement dans la ligne de total.

**Preuve.** `src/main/java/rest/service/impl/EditionBalance.java:114`, `src/main/java/rest/service/dto/BalanceEditionLigneDTO.java:39`, `src/main/resources/reports/balance_vente_caisse.jrxml:14` à `:21` et `:248` à `:297`.

## 3. Autres consommateurs

**Constat.** La recherche des trois identifiants dans les fichiers suivis au commit trouve un seul appel de production à `EditionBalance.lignes`, pour le PDF `balance_vente_caisse`. L’écran lit directement le montant dans la ventilation JSON et conserve son indicateur propre. Les exports Excel du panier et de l’analyse ont leurs propres chemins de construction. Aucun autre rapport ou export recensé ne dépend de la ligne autonome du différé.

**Gravité et origine.** Aucun défaut constaté. Les consommateurs et leurs sources sont antérieurs au commit.

**Preuve.** `src/main/java/rest/BalanceVenteRessource.java:125` à `:135`, `:491`, `:526`, `:690`, `:706`, `:746` et `:763`, `src/main/java/rest/report/ReportUtil.java:528` à `:535`, `src/main/webapp/general/app/view/caisseManager/balance/BalanceSaleCash.js:691` à `:699`.

## 4. Portée de BalanceCreditCaisseCoherenceTest

**Constat.** Le test injecte un montant attendu, parfois nul, vérifie que la ventilation contient ce montant puis contrôle sa valeur formatée en `c4` de TOTAL CAISSE. Il contrôle aussi le libellé en `c3` et compte exactement une occurrence du libellé en cumulant `libelle` et `c3` sur toutes les lignes. Il prouve donc le même montant que la vue et l’unicité du libellé dans les données d’édition pour les cas testés. Les deux branches avec un objet absent ne sont pas exercées par ce test. Le test Jasper existant remplit le gabarit avec une fixture dépourvue des deux objets et ne vérifie ni la présence ni la disposition du différé dans le rendu.

**Gravité et origine.** Faible, lacune de couverture. L’absence de vérification du différé dans le test Jasper est antérieure. La disposition introduite est couverte au niveau Java et reste sans assertion au niveau du rendu.

**Preuve.** `src/test/java/rest/service/impl/BalanceCreditCaisseCoherenceTest.java:198` à `:222`, `src/test/java/rest/report/BalanceVenteCaisseJrxmlTest.java:24` à `:59` et `:77` à `:96`.
