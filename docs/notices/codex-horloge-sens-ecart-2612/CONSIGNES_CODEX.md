# Contre-vérification : sens de l'écart de l'horloge avec Internet (26/12)

LECTURE SEULE : ne rien modifier, ne rien écrire en base, ne lancer aucun test d'écran, aucun serveur, aucun build.
Une campagne tourne sur domain7 (base plaque) : ne pas y toucher.

Modification à relire : `git diff origin/integration/recette-2026-10-29` et les nouveaux fichiers
`src/test/java/util/horloge/MesureSimulee.java`, `src/test/java/rest/service/impl/HorlogeSensEcartTest.java`,
`src/test/e2e/securite/test-horloge-sens-ecart-2612.js`.

## Défaut
`ReferenceTemps.Mesure.ecartMs` = serveur moins Internet. `DecisionHorloge.Entree.ecartInternetMs` = Internet moins
serveur. `HorlogeVeille.entree` transmettait la mesure sans changer le signe : l'erreur de l'horloge était doublée.
Correction : `-m.ecartMs - essaiMurale - essaiEcart`. `HorlogeService.etat` (positif = en avance) est laissé tel quel.

## À vérifier, point par point
1. Le défaut est réel et le nouveau signe est juste, dans les deux sens, y compris pour les paramètres d'essai
   (KEY_HORLOGE_ESSAI_MURALE_MIN, KEY_HORLOGE_ESSAI_DECALAGE), et `HorlogeService` ne doit pas changer.
2. Tous les lecteurs de `maintenantReel()` et `estimationRetenueMs` : dates futures (BL, règlement, vente, facture du
   livré non facturé), journal et veille des ventes en saisie (`VenteSaisieService`), opérations futures
   (`HorlogeService`), traces, messages de blocage, régularisation (sens couvert, délai de 24 h). L'un d'eux
   compensait-il l'erreur et devient-il faux ?
3. Passage de l'ancienne version à la nouvelle : `horloge_repere.estimation_ms` et `regularisation_ouverture_ms`
   écrits avec le mauvais signe, signaux `saisie_signal` datés par l'ancienne heure.
4. Cas limites : minuit, Internet coupé après une mesure, mesure gardée 4 minutes alors que l'horloge vient d'être
   remise à l'heure (préexistant ou aggravé ?), écart énorme (2189), seuil de 30 minutes.
5. Les tests prouvent-ils ce qu'ils disent ? Un test passerait-il aussi avec l'erreur remise ? Le nettoyage de l'e2e
   ne retire-t-il que ce qu'il a créé ? La modification de `test-horloge-blocage-2411.js` est-elle juste ? D'autres
   tests figent-ils l'erreur ?

## Réponse
Liste numérotée en français : fichier et ligne, gravité, introduit ou préexistant, scénario concret avec valeurs,
confirmé ou suspecté. « Aucun point » s'il n'y a rien.
