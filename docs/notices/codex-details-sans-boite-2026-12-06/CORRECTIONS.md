# 3e passage Codex : création du détail sans boîte de message — traitement point par point (07/12/2026)

Codex a relu en lecture seule (`codex exec -s read-only`), retour dans `RETOUR_CODEX.md`. Chaque point est reconfirmé
sur le code ; seul un point prouvé par un test qui échoue est corrigé. Tests sur domain9 (base `laborex_v1_db`),
un par un, sous le verrou du domaine.

| Point | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1. Boîte restante | Masque d'attente modal avant la requête ; 4 replis vers l'ancienne boîte si la zone est introuvable | Masque d'attente : indicateur de progression commun à tout Prestige, préexistant, sans texte à confirmer : ce n'est pas un refus, hors de la décision. Replis : inatteignables, la zone est déclarée dans le même formulaire que celui où on la cherche. **Écarté** | Compteur (masque excepté) : aucune boîte dans les cas 1, 1b, 3, 3b, 3c, 3d, 3e, 3f | Aucune |
| 2. Hors création du détail | `refuser()` et `else if` identiques à l'ancien comportement ; en modification, Entrée sur 0, 1 ou vide (champ facultatif) écrit la cause sous le champ au lieu de la boîte | Confirmé tel qu'annoncé dans les consignes. Le vide déclenchait déjà la boîte « Valeur incorrecte » avant (`null <= 1`) : comportement préexistant, seulement déplacé sous le champ, sans blocage de l'enregistrement. **Pas de défaut** | Création ordinaire 20/20 (article semblable), modification 14/14 (codes géo) | Aucune |
| 3. Ancien motif resté affiché | Un refus de contenance (clic ou Entrée) laisse le motif du refus précédent dans la zone | **Confirmé, introduit au 2e passage** : la zone était vidée après `refusContenance()` ; la touche Entrée ne la touchait pas | Nouveau cas 3e (clic et Entrée après un refus) : **échoue sur 767a9b38c** (zone « Veuillez renseignez les champs obligatoires », puis « Le code …D est déjà utilisé… »), passe après correction | `add.js` : zone vidée avant le contrôle de la contenance ; Entrée sur une contenance ≤ 1 vide aussi la zone |
| 4. Rendu littéral, 1280×600 | Encodage correct ; `statusText` ajouté au code HTTP ; visibilité à confirmer | Encodage confirmé. `statusText` voulu : ligne d'état courte du serveur, jamais le corps de la page. Visibilité déjà contrôlée (zone dans la hauteur de la page à 1280×600, chaque cas). **Écarté** | Nouveau cas 3f : refus JSON `Refus <b>ZZ</b> &amp; <i>fin</i>` rendu à la lettre, aucune balise dans la zone ; **échoue sur un mutant sans `htmlEncode`** (« Refus ZZ & fin », 2 balises) | Aucune (code juste) |
| 5. Portée du test | 3 mutations passeraient : boîte fugace au clic du cas 1, suppression d'`htmlEncode`, message HTTP constant « 500 » | **Confirmé** pour les trois | Cas 1 : compteur posé avant le 1er clic, **échoue sur un mutant à boîte fugace** ; cas 3f (ci-dessus) ; cas 3b : route simulée bien appelée et message entier comparé, **échoue sur le mutant « 500 »** | Test durci |

## Résultats

- `test-creation-detail-durcie-0412.js` : 34/36 sur 767a9b38c (les deux 3e), 33/36 sur chaque mutant (3f, 3b), 34/36
  sur le mutant à boîte fugace (cas 1), **36/36 sur le code corrigé**.
- Non-régression, un par un : déconditionnement depuis la fiche 36/36, suggestion 22/22, vente 17/17, création
  ordinaire (article semblable) 20/20, modification (codes géo) 14/14.

## Restent ouverts (non prouvés, non corrigés)

- Refus de seuils de réserve et désignation faite d'espaces : passent par le même `refuser()` que les cas couverts, mais
  ne sont pas exercés à l'écran.
- Absence de fiche contrôlée par parent et marqueur de détail ; une requête d'écriture vers une autre route que
  `produit/create-detail` ne serait pas comptée.
