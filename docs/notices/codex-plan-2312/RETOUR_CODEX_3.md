### Contre-vérification — 4 anomalies

| Gravité | Fichier et lignes | Scénario |
|---|---|---|
| **Critique** | `basculement.js:268, 651-665` | Passage de la zone A à B, puis échec du chargement. `zoneAvant` contient déjà B. La liste affiche A, mais « Tous sélectionner » peut basculer B. |
| **Élevée** | `FormatUbipharm.java:29, 87, 132` | Ancien fichier de 17 colonnes avec `Qté U G` en G et 3 unités gratuites. Titre non reconnu, UG remplacée silencieusement par 0. |
| **Élevée** | `FormatUbipharm.java:69-72, 89` | Si `EAN secondaire` précède `CIP`, le code secondaire devient le code principal sans refus du parseur. |
| **Élevée** | `FormatUbipharm.java:69-72, 87` | Si `Qté UG commandée` précède `Qté UG livrée`, seule la première est retenue. Pour 5 commandées et 2 livrées, l’import retient 5. |

**Compatibilité :** lecture positionnelle conservée lorsque l’en-tête est entièrement méconnu. Pas de régression identifiée pour les titres usuels avec accents illisibles ou BOM devant l’établissement ou la facture.

**Verdict :** validation déconseillée en l’état. Les cas ci-dessus ne sont pas couverts par `FormatUbipharmCoherenceTest.java`.

Revue statique en lecture seule, sans modification ni exécution des tests.