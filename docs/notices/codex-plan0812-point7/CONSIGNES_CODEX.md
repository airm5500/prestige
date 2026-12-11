# Contre-vérification Codex : plan du 08/12, point 7 (Ventes terminées, aperçu du ticket)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Branche `PRES-/plan0812-point7-apercu-ticket` : `git diff d791dc7ab...HEAD`.

## Besoin validé par l'utilisateur
« Ventes terminées : ajouter un bouton pour prévisualiser le ticket / vente » ; fenêtre d'aperçu validée, avec un
bouton Imprimer.

## Ce qui a changé
- `GenerateTicketServiceImpl.documentsTicket` : types « reedition » (même construction que l'icône « Réimprimer le
  ticket », `reeditionVentesTerminees`) et « depot » (`lunchPrinterForTicketDepot`) ; `largeurPapierPoste()`.
- `SalesRessource` : `GET vente/ticket/{type}/{id}/image` et `/image/texte` acceptent ces types ; sans largeur,
  l'aperçu du poste prend la largeur de l'imprimante du poste (règle pure `largeurImage`).
- Écran : icône loupe « Aperçu du ticket » (`VentesFinis.js`, colonne d'actions élargie à 392 px), fenêtre
  (`VenteFinisCtr.apercuTicket`) : images, « Imprimer » (même chemin que l'icône, y compris la règle datemisajour),
  « Fermer ».
- Tests : `ApercuTicketLargeurCoherenceTest` (20 000 cas), e2e
  `src/test/e2e/plan0812/test-apercu-ticket-ventes-terminees-0812.js`.

## Questions (pour chaque point : fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. L'aperçu montre-t-il exactement ce que « Réimprimer le ticket » imprimera (comptant, assurance, ventes liées,
   dépôt, vente copiée, vente avant `datemisajour`, ancien modèle de ticket, largeur 58 / 80) ? Écarts possibles ?
2. Le chemin d'aperçu peut-il écrire quelque chose (compteurs d'impression, journaux, état de vente, ouverture de
   tiroir, envoi à l'imprimante) ou laisser un ThreadLocal positionné ?
3. Droits : un utilisateur connecté peut-il voir le ticket de n'importe quelle vente par cette route ? Était-ce déjà le
   cas (routes `apercu` existantes) ?
4. Écran : régressions possibles (largeur de la colonne d'actions, autres icônes, double clic, fenêtre restée ouverte,
   réponse tardive après fermeture, échappement HTML du titre).
5. Coût : rendu PNG côté serveur, taille de la réponse, `findPrintService` à chaque aperçu.
6. Les tests prouvent-ils ce qu'ils annoncent (oracles, cas dépôt non joué faute de données, nettoyage) ?
7. Toute autre erreur : règles de `CLAUDE.md`, textes.

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
