**N26 corrigé.** Achat rétabli à 100, vente à 220 → 55 %.

**Limite de rétrocompatibilité.** Une facture enregistrée avant ce commit conserve `fiche_marque = 50`. Dans le même scénario, `rendreFiche` restaure 50 % au lieu de 55 %. Le défaut persiste sur les anciennes factures, sans constituer une nouvelle régression.

**Avis : fusion possible.** Aucun nouveau défaut réaliste établi.

Lecture seule, aucun test exécuté.