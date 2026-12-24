# Fichiers d'exportation par grossiste (demande du 23/12, partie export)

## Ce qui change
- Menu Grossiste, onglet « Fichiers d'exportation » : un réglage par grossiste (colonnes, ordre, titres, texte fixe,
  séparateur, CSV ou Excel, dates, accents), avec un aperçu sur sa dernière commande.
- « Exporter CSV » (icône de la liste et bouton dans la commande) utilise ce réglage.
- Sans réglage, rien ne change : code ; quantité. L'export Excel « détails produits » n'est pas touché.

## Où la donnée apparaît, et le test qui compare
Aperçu, fichier de l'icône, fichier du bouton, classeur Excel, base : `grossiste/test-fichiers-export-2412.js` (34/34).

## Règles de calcul
Montant = quantité × prix d'achat ; code habituel = EAN13, sinon code grossiste, sinon CIP. `ModeleExportCoherenceTest` :
3 000 commandes tirées au hasard, CSV et Excel relus case par case ; fichier habituel comparé à l'octet près.

## Bilan avant / après
Seule la table des réglages change ; commandes, BL, lots et mouvements intacts.

## Contre-vérification Codex
| Point | Reconfirmation | Suite |
|---|---|---|
| 1. Confirmation reportée sur un autre grossiste | Vrai, aussi dans l'onglet d'importation déjà livré | Test en échec, puis corrigé dans les deux onglets |
| 2. HTML dans le nom d'un grossiste | Vrai | Test en échec, puis corrigé dans les deux onglets |
| 3. Nettoyage du test | Marque unique au lancement, base locale | Réécrit par marque ; reste théorique écarté |
| 4. Réponse tardive | Vrai | Test en échec, puis corrigé |
| 5. Aperçu en attente au changement de grossiste | Vrai | Test en échec, puis corrigé |
| 6. Contrôle de session tardif | Faux : le filtre de session refuse avant (401) | Contrôle en double retiré |
| 7. Caractère impossible en Windows (ANSI) | Vrai à l'aperçu | Signalé à l'aperçu ; une commande ultérieure peut encore donner « ? » dans une désignation |

Trouvé par le test : un réglage sans code donnait « erreur du serveur » au lieu de l'explication ; corrigé.

## Tests rejoués (domain6, laborex_v1_db)
Export 34/34, import 36/36, mise à jour grossiste 39/39. Campagne complète : à lancer après fusion.
