### Important
- **I3 — Partiellement corrigé** · `test-stat-famille-veto-0201.js:93-94`  
  Les montants sont recherchés dans tout le PDF. Deux familles dont les montants sont intervertis passent encore le test.

### Mineur
- **M2 — Risque résiduel** · `test-stat-famille-veto-0201.js:172`  
  Si `b.close()` échoue, le droit temporaire et les données modifiées ne sont pas restaurés.

### Ancien défaut à signaler
- **I2** · `Balance.java:1076`  
  Du 01/01/2026 au 01/01/2027, le PDF sélectionne encore le modèle court avec cumul. Hors périmètre convenu.

### Corrections validées
- **B1** · `FamilleArticleServiceImpl.java:109` — tri compatible avec plusieurs codes nuls.
- **B2** · `FlywayStartupBean.java:113-132`, `FlywayRepetableEnEchecTest.java:122-153` — reprise ciblée sur `7.6.41.2203`, conservation des données et migration suivante couvertes.
- **I1** · `FamilleArticleServiceImpl.java:933,1040-1041` — articles sans famille inclus dans le dénominateur HT.
- **Cumul** · `FamilleArticleRessource.java:142`, `FamilleArticleStatVeto.js:95`, `FamilleArticleServiceImpl.java:1013` — défaut vrai, écran faux, PDF conservé.
- **Montants négatifs et mois abrégés** · `ComparaisonFamillesVeto.js:172-178,197-202` — cohérents.

Relecture statique uniquement. `git diff --check` propre. Aucun fichier modifié.

**FUSIONNABLE**