# Contre-vérification : écran de vente désorganisé (19/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, ne lance aucun déploiement.

## Contexte
Photo d'un poste : écran de vente avec Assurance + Prescription. Bandeau du titre écrasé. Boutons « POINT MOBILE MONEY », zone de scan et « Ventes en attente » qui débordent sous le bandeau et sortent à droite. Rien sous la ligne Type / Nature / Vendeur (sans produit, l'écran sain montre pourtant les blocs client, produit, grille et règlement).
Reproduit : mise en page calculée pendant que l'écran est masqué, puis réaffiché sans nouvelle mise en page. Le déclencheur réel n'est pas connu.

## Changement (commit b1716527e, branche PRES-/vente-mise-en-page-bloquee-1912)
- `src/main/webapp/general/app.js` : second filet (après celui des mises en page suspendues). Relevé chaque seconde sur `doventemanager` / `doventeendepot` visible. Si un bouton de l'en-tête descend sous le bandeau deux relevés de suite : `updateLayout()` et incident WARN ; si toujours désorganisé : ERROR et pause de 30 s.
- `src/test/e2e/vente/test-vente-entete-desorganisee-1912.js` : test e2e (14/14 ; échoue sur l'ancien code).

## Ce que j'attends
1. Défauts réels du filet : fausses alertes possibles sur un écran sain (fenêtre étroite, zoom, bouton masqué, en-tête en dépôt, fenêtre surgissante au-dessus, pendant une mise en page) ; boucle de remises en page ; coût (gel) d'un relevé par seconde ; erreur si l'écran est détruit entre deux relevés ; `ecranCourant` absent.
2. Le critère « bouton sous le bandeau » couvre-t-il la photo ? Un autre signe plus fiable ?
3. Le test : prouve-t-il vraiment ce qu'il dit (vrai chemin, état de la photo, nettoyage limité aux incidents marqués, bilan) ? Cas manquants (vente en dépôt non couverte, à dire).
4. Régressions possibles sur les autres écrans.

Pour chaque point : fichier et ligne, préexistant ou introduit, gravité, et comment le prouver par un test qui échoue. Écris ta réponse complète en sortie.
