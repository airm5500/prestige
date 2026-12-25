# Contre-vérification n° 4 (lecture seule)

Ne rien modifier. Ne rien écrire en base. Ne pas ouvrir `D:\CONF\LABOREX\CONF`. Branche `PRES-/fusion-suggestion-statut-2112`.
Ton avis précédent : `codex-3.log` ; suite donnée : `RETOUR_CODEX.md` (même dossier).

## A. Reconfirmer les 5 corrections de la relecture 3 (`git diff 6b7cffb48..b5593d136 -- src/main`)
5.2 (un seul `failure` dans `lireGardeFou`), 6.2 (boîte dédiée `Ext.window.MessageBox` pour le « Oui » de fin de saisie),
7.3 (bouton du bas : identifiant capturé, refus si la coche a changé), 7.5 (Commander et Cloner sur l'enregistrement
confirmé), 5.4 (rien ne part si l'écran est fermé). Chaque correction est-elle juste, complète, sans régression ?

## B. Relire les changements depuis b5593d136 (`git diff b5593d136..HEAD -- src/main src/test/e2e/plan2012`)
1. Point 3.2.1 : `SuggestionImpl.mergeSuggestion` + `ajouterCommandeDirecte` (ancienne fusion après changement de
   grossiste : une suggestion commandée directement passe sa date et son mode au garde-fou de la cible). Test :
   `plan2012/test-ancienne-fusion-garde-fou-2112.js` (échoue sur l'ancien code : garde-fou vide).
2. Garde-fou côté serveur : `SuggestionImpl.refusGardeFou` / `PARAM_CONFIRME` (`confirmeDejaCommandee=1`), contrôlé
   dans `SuggestionRessource` (POST `{id}/commandee`, GET `csv`), `SuggestionPharmaMlRessource` (POST `{id}` et
   `{id}/envoi`), `CommandeRessource` (`transform-order`, `clone-suggestion-order`). L'écran envoie le paramètre
   seulement après le second clic : `EnvoiPharmaMl.commanderCsv` / `commanderSuggestion(id, apres, confirme)`,
   `Suggestion_Manager.js`, `SuggerercdeManager.js`.
   - Une route de commande manque-t-elle (autre chemin qui crée une commande ou marque commandée une suggestion) ?
   - Une suggestion SANS garde-fou peut-elle être refusée (non-régression, y compris les applications mobiles qui
     appellent `v1/suggestion-pharmaml`) ?
   - Un parcours d'écran confirmé en deux clics peut-il ne pas envoyer le paramètre (refus inattendu) ou l'envoyer
     sans second clic (contournement) ?
   - Réponse 409 côté écran : message affiché, rien de navigué vers une page d'erreur ?
   Test : bloc « Garde-fou serveur » de `plan2012/test-fusion-suggestion-statut-2112.js` (appels directs refusés,
   rien d'écrit ; échoue sur l'ancien code : l'appel direct marque la suggestion commandée).

Pour chaque point : constat, gravité (bloquant / à corriger / mineur), défaut introduit ou préexistant, essai qui le
prouverait. Conclure par un avis (favorable / défavorable). Réponse complète en sortie, en français.
