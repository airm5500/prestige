**Avis favorable sur HEAD `f15ca906b`.**

- **Point 1** — Confirmé. `EtatLectures` garantit une lecture par liste, manuelle ou automatique, au sein d’une même JVM.
- **Points 4 et 5** — Corrigés. Aucun interblocage ni boucle de connexion identifié. Une seule reconnexion par appel.
- **Point 6** — Corrigé. Les BL sans identifiant valide sont refusés.
- **Point 7** — Corrigé. Migration idempotente, limitée aux deux listes de promotions.

Aucune nouvelle régression identifiée. Point 2 à confirmer sur le vrai site TEDIS. Point 3 préexistant.

Relecture statique uniquement, sans modification ni exécution des tests.