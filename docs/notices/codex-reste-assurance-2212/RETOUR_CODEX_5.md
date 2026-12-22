## Cinquième relecture du 22/12/2026

Branche `PRES-/message-reste-assurance-2212`, comparaison avec `f50d65b2e`, modifications locales comprises. Aucun fichier modifié pendant la relecture.

### 1. Réponse tardive de `/parts` — Corrigé

**Scénario vérifié en simulation**

1. Saisir un taux de 100 %.
2. Retarder la réponse de `/parts`.
3. Masquer la question.
4. Laisser arriver les montants.
5. Appuyer sur Entrée.

| Résultat | Avant | Après |
|---|---|---|
| Réapparition de la question | Oui | Non |
| Écouteurs conservés | Oui | Non |
| Envoi de `PUT /premier` | Oui | Non |

La protection ajoutée dans `VenteCtr.js:11320` fonctionne.

**Origine** — Défaut préexistant corrigé.  
**Gravité initiale** — Élevée.

### 2. Retrait des colonnes — Corrigé sur le chemin testé

Lorsque les références disparaissent pendant une question en attente, `VenteCtr.js:11067` annule désormais la question avant de retirer les colonnes.

La réponse tardive ne rétablit plus la question et Entrée ne confirme rien.

**Origine** — Défaut préexistant corrigé.  
**Gravité initiale** — Élevée.

### 3. Question sortie de l’écran par défilement — Bloquant

`VenteVNO.js:1953-1956` et `VenteCtr.js:11263-11272`.

**Scénario réaliste**

1. Sur un écran de 1280 × 600, saisir un taux de 100 %.
2. Attendre l’affichage des montants.
3. Remonter la page à la molette jusqu’à faire disparaître la question sous le bord inférieur de la fenêtre.
4. Appuyer sur Entrée sans effectuer de clic intermédiaire.

La vérification actuelle repose sur :

```javascript
return !!message && message.isVisible()
    && message.hasCls('vp-ref-message-question');
```

Elle ne contrôle pas la position du message dans la zone visible. Le défilement à la molette ne déclenche pas non plus l’annulation associée au clic.

La simulation avec un composant déclaré visible mais situé hors écran aboutit à un `PUT /premier` dans les deux versions.

**Origine** — Préexistant.  
**Gravité** — Élevée, car une modification de la prise en charge peut être confirmée sans que la question soit lisible à cet instant.

**Correction recommandée** — Vérifier également la position du message par rapport à la fenêtre et à son conteneur défilant avant toute confirmation. Ajouter un test navigateur avec défilement à la molette.

### 4. Couverture du nouveau test — Amélioration

Le nouveau test attend `/parts` avec un délai maximal de quinze secondes, puis transforme une expiration en `null` sans contrôler cette valeur.

Le test peut donc réussir même si aucune réponse tardive n’est effectivement arrivée.

**Origine** — Introduit dans cette modification.  
**Gravité** — Faible, limitée à la fiabilité du test.

Il faudrait exiger la réception effective de la réponse avant de valider le scénario.

### Vérifications effectuées

- Lecture du retour précédent et du diff complet.
- Recherche des chemins de confirmation et de retrait des colonnes.
- Simulations JavaScript en mémoire sur les deux versions du contrôleur.

Les tests navigateur, Java et base de données n’ont pas été exécutés. Le scénario de défilement reste à reproduire dans le navigateur réel.

### Avis final

Les points 3 et 4 de la quatrième relecture sont corrigés pour le masquage explicite testé. Une réserve subsiste concernant la confirmation d’une question sortie de la zone visible par défilement.

**défavorable**