# Fenêtre du détail d'une facture de groupe (23/12) : reconfirmation

## Défauts corrigés (`facturegroupe.js`, aucun changement côté serveur)
| Défaut, préexistant | Cause | Preuve |
|---|---|---|
| La recherche par numéro ne filtre rien | L'écran envoyait `search_value`, le serveur lit `query` | e2e « Recherche… » |
| Recherche ou choix d'un organisme depuis la page 2 : page vide | La page courante était gardée | e2e « lancée de la page 2 », « Organisme seul » |
| Après une suppression, la liste se vide | Rechargement sans numéro ni groupe | e2e « Suppression dès l'ouverture » (0 ligne au lieu de 20) |

Correction d'une annonce du 22/12 : la liste se vidait, elle ne montrait pas de factures d'autres groupes.

## Relecture (`codex.log`) : aucune régression trouvée, y compris sur l'ajout du numéro dans la confirmation des avoirs
| Point | Reconfirmé | Suite |
|---|---|---|
| Nettoyage du journal trop large dans le test | Oui, introduit | Corrigé : numéros exacts |
| Contrôle « recherche conservée en page 2 » toujours vrai | Oui, introduit | Corrigé : 21 trouvées sur 25 |
| Facture soldée seule en page 2 : faux échec | Oui, introduit | Corrigé |
| Test de délai : réponses chronométrées non contrôlées | Oui, introduit | Corrigé |
| Tri des pages indéterminé côté serveur | Non prouvé : 15 vrais groupes de plus de 20 factures sans doublon ni oubli | Contrôle gardé, code non touché |
| Nom de groupe tronqué à 30 caractères | Sans effet constaté : le numéro de facture suit | - |

## Résultats sur domain6 / laborex_v1_db
- Détail : 31/31 ; sur l'ancienne fenêtre (`ANCIEN=fichier`) 16/27.
- Comptes FNE et groupe : 96/96. Tests unitaires FNE : 39/39.
- Liste des factures de groupe, 50 pages de 20 lignes : médiane 58 ms sans les compteurs, 73 ms avec ; 90e centile 75 et 150 ms.
