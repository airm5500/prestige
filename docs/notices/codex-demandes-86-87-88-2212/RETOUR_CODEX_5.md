### Points relevés

| Gravité | Fichier, lignes | Scénario | Origine |
|---|---|---|---|
| **Critique** | `pic/pic-officine.js:312-313,641-646` | Si la famille est remise puis sa copie supprimée, une interruption laisse les copies grossistes et lots inaccessibles à `NETTOYER_SEUL=1`. Si la première copie est conservée mais les suivantes supprimées, la reprise échoue également. | Préexistant, aggravé par la nouvelle conservation sélective |
| **Critique** | `pic/pic-officine.js:349` | Un nouvel essai détruit les copies restantes d'un essai interrompu et sauvegarde des données potentiellement déjà altérées. | Préexistant |
| **Élevée** | `outils/remise-identique.js:25,34` | Une modification concurrente du même produit après la lecture du maximum voit son historique supprimé. Une interruption entre deux lots laisse également des historiques antidatés que la reprise ne supprimera plus. | Introduit |
| **Élevée** | `pic/pic-officine.js:649` | Toute activité concurrente sur les produits sélectionnés depuis `DEBUT` perd son historique, même si la remise est incomplète. | Préexistant |
| **Élevée** | `outils/remise-identique.js:36-39` | Le contrôle `<=>` respecte la collation. Une différence de casse ou d'accent peut passer inaperçue et autoriser la suppression de la copie. | Introduit |
| **Moyenne** | `pic/pic-officine.js:645,659-663` | Une remise incomplète est seulement journalisée. Le bilan par nombre de lignes peut rester vert malgré des valeurs incorrectes. | Introduit pour ce nouveau chemin |
| **Moyenne** | `outils/test-remise-identique.js:29-42` | Le test ne couvre ni interruption entre lots, ni reprise partielle, ni concurrence. Il supprime une ligne grossiste, sans éprouver la recréation d'une famille. | Introduit |

### Points rassurants

- **Heure de session**, lignes 29-31 du module. `SET TIMESTAMP` et son rétablissement restent dans le même bloc SQL.
- **Lots**, lignes 22-24. Le découpage ne sépare pas les instructions d'une même remise individuelle.
- **Lectures vides**. Les deux appelants utilisent une lecture avec témoin et reprises. Le contrôle final refuse également une réponse vide.
- La séparation `INSERT` des absentes puis `UPDATE` corrige bien le mécanisme responsable du prix moyen écrasé.

**Avis : défavorable en l'état.** Conserver toutes les copies jusqu'à validation globale, refuser un nouvel essai si elles existent et sécuriser l'attribution des historiques avant validation.

Relecture statique uniquement. Aucune construction, aucun test, aucun accès à la base. Les définitions complètes des déclencheurs concernés n'ont pas été retrouvées dans les migrations consultées.