# Endurance de la vente et compteurs de la sonde : compte rendu (13/12/2026)

Branche `PRES-/endurance-vente-1312` (partie de eecae3cb7). Demande : à sanwi, la vente est fluide le matin et lente le
soir ; chercher une accumulation dans le navigateur, et faire relever par la sonde, en production, de quoi la voir.

## Résultats

- 500 ventes au clavier dans le même onglet (Chromium, domain8, WAR 0d96c41ad, comptant, 1 196 lignes, 54 retraits de
  ligne) : 17/17. Composants ExtJS 273, magasins 5, cache 979–980, écouteurs 1 037–1 038, intervalles 10 : à plat de la
  50e à la 500e vente. Nœuds du document : 2 488 à 50 ventes, puis 2 700–2 774, stables. Mémoire : +0,35 Mo pour 100 ventes,
  de moins en moins. Délai de frappe (9e décile) et durée d'une vente : pentes négatives.
  **Aucune accumulation sur le chemin comptant.** La lenteur de sanwi est à chercher ailleurs : assurance, client, mise
  en attente, Firefox, mémoire des postes (CAISSE5 à 512 Mo).
- Sonde intégrée : 38/38 (cas I : relevé automatique, relevé = page, rapprochement résumé ↔ ligne du serveur, relance de
  la page comptée). `SondeGelsJournalTest` : 13/13.

## Contre-vérification Codex (RETOUR_CODEX.md) et reconfirmation

| Point | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| Écran (`xtype`) accepté s'il a la forme d'un identifiant | Confirmé, moyenne | Filtre préexistant, déjà utilisé pour tous les écrans du journal ; un CIP est refusé (test du 11/12). Pas de défaut introduit | Test du journal : écran fait de chiffres vidé | Aucune |
| `chargement.heure` jamais renseignée | Confirmé, faible, introduit | Confirmé : donnée écrite et jamais remplie | Cas I exige `HH:mm:ss` : **rouge sur l'ancien WAR (36/38), vert après (38/38)** | `chargement.heure = heure()` (sonde-gels.js) |
| Minuteur des relevés après désactivation | Confirmé, faible | Au plus 12 relevés gardés en mémoire, jamais envoyés ; coût nul | — | Aucune (suite possible) |
| Coût de `getElementsByTagName('*')` | Suspecté | Une fois toutes les 10 min ; ~2 800 nœuds sur la vente | — | Aucune |
| Ventes comptées sur un statut 200 (refus métier en 200) | Confirmé, moyenne | Vrai, mais le compteur sert à situer une courbe, pas à compter la caisse ; écart attendu faible | — | Aucune ; limite notée |
| Numéro de chargement, onglet dupliqué | Confirmé, moyenne | Comportement du `sessionStorage` ; l'onglet dupliqué est déjà repéré par son identifiant | — | Aucune ; limite notée |
| Pentes sur une série trop courte | Confirmé, moyenne | Confirmé : un seul relevé donnait une pente nulle | Nouveau contrôle « au moins 3 relevés » : **rouge à 100 ventes (2 relevés)** | Contrôle ajouté, commentaire corrigé |
| Écran = base comparé en totaux seulement | Confirmé, moyenne | Confirmé | Rapprochement vente par vente (identifiants de clôture ↔ ventes closes) : 100/100 | Contrôle ajouté |
| Nettoyage partiel possible | Suspecté | Confirmé par deux incidents (ci-dessous) ; helper préexistant | — | Suite à donner (helper partagé) |
| « Entrée vers le net sans effet » (47/500) | Suspecté | Indéterminé : écran ou attente du test | — | Constat, suite à donner |
| Test du journal : 12e relevé et troncature non exercés | Remarque | Confirmé | 0 à 15 relevés, heures et écrans mal formés : 13/13 | Test renforcé |

## Incidents

- Le WAR de la branche d'endurance part d'eecae3cb7 : il n'a pas la correction des touches perdues (0d96c41ad). En début
  de ligne, il perd les premiers chiffres du CIP : « 7500012 » devient « 012 ». Les passages d'endurance se jouent donc sur
  le WAR 0d96c41ad (la sonde seule sur le WAR de la branche).
- Deux fois, une lecture du helper `audits/commun.js` a rendu un résultat vide sans erreur : origine du stock ou nombre de
  ventes d'un produit. La même requête, rejouée seule, répond normalement. `A.nettoyer` s'est alors arrêté avant de remettre
  les stocks : 8 puis 7 produits restés vers 500. Ils ont été remis selon `stock_snapshot_day` du 13/12, après avoir vérifié
  qu'aucun mouvement n'avait eu lieu depuis et qu'aucune vente d'essai ne restait. `VENTE_EFFET_CHARGEMENT` est resté à
  « mieux ».
- Pendant l'essai de pic d'une autre session (6 caisses sur domain2, même poste), la vente 15 d'un passage de 150 ventes a
  perdu la première touche du CIP en début de vente (« 4637378 » devenu « 637378 »), sur le WAR 0d96c41ad. **Suspecté** :
  jamais vu dans les 500 ventes sans charge ; à rejouer sous charge, seul.
