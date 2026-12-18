# Reconfirmation du retour Codex, tour 2 (a4d2107ce et liste des bons)

| Point de Codex | Reconfirmation | Suite |
|---|---|---|
| Part enregistrée au lieu du recalcul : unité, signe, annulations, avoir | confirmé correct | — |
| **Ventilation TVA (et rapport d'activité, PDF de la balance) ≠ net sur une vente servie en partie** | **confirmé par un test qui échoue** sur a4d2107ce : J2 TVA 3 800 / net 4 600 ; J1..J2 18 500 / 19 300 (31/33) | **corrigé** : TVAS_SQL répartit la part enregistrée de chaque vente sur ses lignes au prorata de leurs UG ; 33/33 |
| UG de produits dont la zone est hors CA | confirmé dans le code, **préexistant** (calcul fait à la vente) | non corrigé, signalé |
| Tableau de bord sans filtre crédit | suspecté (aucun chemin normal ne pose d'UG sur une vente à crédit) | non corrigé |
| Remise sur une vente entièrement en UG (net négatif) | préexistant, règle métier à confirmer | non corrigé, signalé |
| CA_PAR_JOUR_SQL (graphiques comparatifs) sans retrait UG | préexistant | non corrigé, signalé |
| Test : visibilité CRÉDIT et TOTAL, totaux attendus en dur, contrôle TVA | confirmé | ajouté (14 700 / 4 600 / 19 300, TVA = net) |
| Test : vente G simulée (servie = vendue) | confirmé ; le test vérifie les états, pas la clôture | laissé tel quel, signalé |
| Liste des bons : puce, police 11, encodage WinAnsi, liste avec produits | confirmés corrects | — |
| Liste des bons : nom de tiers payant vide → puce seule | confirmé dans le code (regroupement préexistant sous « ») | non corrigé (aucun test ne le prouve), signalé |
| Liste des bons : nom très long, variante par groupe non testée | suspecté / couverture | signalé |
| listAllBons sans tiers payant (« gap [4 -> 6] », ferke) | **préexistant confirmé** par Codex | hors de cette branche, à traiter à part |
