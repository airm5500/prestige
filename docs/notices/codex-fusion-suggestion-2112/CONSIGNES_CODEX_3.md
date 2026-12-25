# Contre-vérification n° 3 : corrections faites après la contre-vérification n° 2 (lecture seule)

Ne rien modifier. Ne rien écrire en base. Ne pas ouvrir `D:\CONF\LABOREX\CONF`.
Branche `PRES-/fusion-suggestion-statut-2112`. Partie à relire : `git diff 23150e03a..HEAD -- src/main` (ton avis
précédent : `codex-2.log` dans ce dossier ; la règle du 21/12 y est rappelée, voir `CONSIGNES_CODEX_2.md`).

Corrections faites, à vérifier une par une (citer fichier et ligne) :
- garde-fou hérité : `heriterDejaCommandee` (ancienne fusion `mergeSuggestion`, éclatement, clonage
  `OrderServiceImpl.cloneSuggestionOrder`, reliquat de `retirerLignesCouvertes`) ;
- `refuserSiFusionnee` : quantité, prix d'achat, prix de vente validés sans changement ne repassent pas MANUELLE ;
- `changeGrossiste` : changer de grossiste = modification ;
- `SuggerercdeManager.js` : objet `gardeFouLu` capturé ; bouton désactivé pendant la lecture du garde-fou
  (`lireGardeFou(id, suite, bouton)`) ; « Oui » de la fin de saisie en deux clics (`armerOuiFinSaisie`,
  `rendreOuiFinSaisie`, surcharge temporaire du `handler` du bouton de `Ext.MessageBox`) ;
- `Suggestion_Manager.js` : bouton du bas relu au serveur et réarmé si la suggestion cochée change ; icône CSV qui
  agit sur l'enregistrement confirmé ; colonne « Commander » avec garde-fou ; icône (i) avant la pastille ;
- migration : `str_DEJA_COMMANDEE` en TEXT.

Questions : chaque correction est-elle juste et complète ? Introduit-elle une régression (suggestion ordinaire,
autres fenêtres `Ext.MessageBox` après la fin de saisie, bouton resté désactivé, double appel) ? Pour chaque point :
constat, gravité (bloquant / à corriger / mineur), essai qui le prouverait. Réponse complète en sortie, en français.
