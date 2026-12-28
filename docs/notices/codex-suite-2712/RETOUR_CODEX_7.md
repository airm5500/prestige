**Deux points corrigés sur trois, un partiellement.**

- ✅ Téléphone de la fiche, puis celui de la vente, puis adresse si elle ressemble à un numéro.
- ✅ Nom et prénom nuls correctement traités.
- ⚠️ Noms longs : police réduite à 8,5 et test de 72 caractères ajouté, mais le champ reste fixe. Une troncature demeure possible.

**Aucune régression identifiée** sur la liste des avoirs. L’ordonnancier conserve bien `numeroClient` inchangé.

Lecture statique de `7b90026ef`, sans exécution des tests ni rendu Jasper.