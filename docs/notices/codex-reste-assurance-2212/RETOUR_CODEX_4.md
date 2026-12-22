## Quatrième relecture du 22/12/2026

Branche `PRES-/message-reste-assurance-2212`, comparaison `876a82123..f50d65b2e`. Aucun fichier modifié.

### 1. Entrée maintenue — Correct

La répétition automatique d’Entrée est désormais ignorée. La question reste affichée et aucune confirmation n’est envoyée.

**Origine** — Défaut préexistant corrigé.  
**Gravité initiale** — Élevée.

### 2. Réponse tardive de `/premier` — Correct

Après confirmation de la ligne A et ouverture d’une question sur la ligne B, j’ai vérifié les trois situations suivantes.

| Réponse de A | Résultat |
|---|---|
| Refus métier | Question B annulée, refus conservé |
| Erreur HTTP | Question B annulée, erreur conservée |
| Réussite | Question B conservée |

Les réponses tardives de `/parts` ne rétablissent pas une question annulée dans ces trois situations.

**Origine** — Défaut préexistant corrigé.  
**Gravité initiale** — Élevée.

### 3. Réapparition d’une question masquée — Bloquant

`VenteCtr.js:11315-11341` et `VenteVNO.js:1904`

**Scénario reproduit en simulation**

1. Saisir un taux de 100 %.
2. Retarder la réponse de `/parts`.
3. Masquer la question avec `afficherMessageReferenceTp(null)`, comme lors du retrait des colonnes de référence.
4. Laisser arriver la réponse de `/parts`.
5. La question réapparaît.
6. Entrée déclenche un `PUT /premier`.

`annoncerParts` vérifie l’identité de la question et de la vente, mais ne vérifie pas si la question est encore affichée.

La nouvelle protection `questionReferenceTpAffichee()` intervient trop tard dans ce scénario, puisque la question a déjà été réaffichée.

**Origine** — Préexistant, reproduit dans les deux versions.  
**Gravité** — Élevée si le retrait des colonnes intervient pendant une demande en attente.

**Correction recommandée** — Annuler explicitement la question lors du retrait des colonnes et vérifier sa visibilité avant le réaffichage par `annoncerParts`.

### 4. Retrait des écouteurs — Partiellement correct

Les écouteurs `keydown` et `mousedown` sont correctement retirés lors d’une annulation explicite, d’une confirmation ou d’un refus tardif.

En revanche, le simple masquage du message conserve les deux écouteurs. Une réponse tardive peut alors réactiver la question décrite au point 3.

**Origine** — Préexistant.  
**Gravité** — Modérée isolément, élevée en combinaison avec le point 3.

### 5. Autres vérifications

| Point | Avis |
|---|---|
| Entrée sur une question masquée, sans réponse intermédiaire de `/parts` | Correct |
| Message de réussite avec prix de référence inférieur | Corrigé à la lecture |
| Double assurance sans prix de référence | Aucune régression identifiée en simulation |
| Réponse de `/parts` après annulation explicite | Correct |

### Vérifications effectuées

J’ai exécuté des simulations JavaScript en mémoire avec les fonctions extraites des deux versions du contrôleur. Les tests navigateur, Java et base de données n’ont pas été exécutés. Le scénario complet de retrait des colonnes reste à confirmer dans le navigateur.

### Avis final

Les deux réserves bloquantes de la troisième relecture sont corrigées. Il subsiste néanmoins une possibilité de réapparition d’une question précédemment masquée, avec maintien de ses écouteurs.

**défavorable**