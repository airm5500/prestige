# Retour de la contre-vérification Codex — corrections du 20/12

Réponse complète : `codex.log`. Avis général : **favorable aux deux corrections**.

## Logo du second mode mobile (`PRES-/icone-second-mode-2012`)

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| Cause : logo 128 px en fond d'une case 16 px sans réduction | Confirmé (coin haut gauche transparent pour ORANGE, WAVE, MOOV ; MTN coloré) | Reproduit : 0 % de pixels colorés pour ORANGE et WAVE sur l'ancien code | Corrigé, 15/15 |
| Autres endroits avec un logo 128 px non réduit | Faux positif (liste, combo, champ, tuiles : images dimensionnées) | D'accord | Rien |
| Vente en dépôt et assurance | Couvert par la même règle CSS (même vue) | D'accord, même composant `btnExtraMode` | Rien |
| Icône générique et bouton F7 (`vp-btn-extra`) | Sans dégradation | Test : icône générique toujours visible (47-48 %) | Rien |
| Ancien logo réaffiché après un changement rapide de mode | Suspecté, préexistant | Non prouvé | Pas de correction (règle : défaut prouvé seulement) |
| Faiblesses du test (seuil 15 %, MTN, ciblage `.first()`) | MTN passe le seul contrôle de couleur, mais échoue au contrôle de taille | D'accord : l'ancien code échoue sur MTN (taille) | Rien |

## Différé clients (`PRES-/balance-differe-comptant-2012`)

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| Vente comptant 1 210, rien encaissé : différé publié | Confirmé (`typeReglementId` 1 normal : le mode 4 est converti en 1) | Constaté sur plaque, prouvé par les tests unitaires et l'écran | Corrigé |
| Double comptage (plusieurs lignes, deux modes) | Faux positif | D'accord | Rien |
| Lecteur oublié de `differeClientCredit` | Aucun sur la branche ; la branche des menus « tout compris » l'utilise encore | Session des menus prévenue | Adaptation au rebase |
| Ancien JavaScript en cache avec le nouveau serveur | Tuile absente | Livraison du WAR complet (serveur + écran ensemble) | Rien |
| Ticket Z, récapitulatif d'activité | Déjà comptent le différé comptant | D'accord | Rien |
| Nombre de tirages annoncé (3 000) | Inexact : 300 dans la boucle du différé | Erreur de consigne, le test lui-même est juste | Rien |
| Modification d'une vente en dépôt : contre-écriture sans emplacement | Suspecté, préexistant | Non prouvé | Proposé à part, test d'abord |
| Ticket Z : reste négatif d'une annulation un autre jour ignoré | Suspecté, préexistant | Non prouvé | Proposé à part, test d'abord |
| Crédit réglé en entier en mode différé, reste conservé | Suspecté, préexistant | Non prouvé | Proposé à part, test d'abord |
| `montantRecu` / `montantPaye` / règlements divergents | Suspecté, préexistant | Non prouvé | Proposé à part, test d'abord |
| Seuils de 1 à 5 F | Confirmé dans le code, faible | Préexistant | Proposé à part |
| Test e2e alimenté en SQL | Limite | Le cas réel (vente au comptant en différé) est aussi reproduit dans la base plaque | Rien |
