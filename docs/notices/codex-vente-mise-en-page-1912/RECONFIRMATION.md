# Reconfirmation des points de Codex (écran de vente vide, 19/12)

| Point Codex | Avis Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1.1 / 1.2 suspension légitime reprise par le filet | faux positif | aucune suspension globale asynchrone trouvée non plus | — | aucune |
| 1.3 limite future du filet | suspecté | remarque : une future suspension asynchrone serait reprise ; commentaire dans app.js | — | aucune |
| 2.1 / 2.2 boucle, coût | faux positif | confirmé faux positif | — | aucune |
| 2.3 exception pendant la reprise absorbée, rien remonté | confirmé | reproduit : flushLayouts qui lève → aucun incident (test cas 4 rouge sur 8ce91be3a) | cas 4 | try/catch par reprise, ERROR avec pile, compteur final contrôlé |
| 2.4 échecs répétés | suspecté | traité avec 2.3 : ERROR si reste > 0, arrêt après 10 échecs | cas 4 | idem |
| 2.5 remontée dédupliquée | confirmé, limite | comportement voulu de reportError (20 par page) | — | aucune |
| 3.1 quatre protections | confirmé | — | cas 5 | faites |
| 3.3 / 3.4 / 3.5 suspensions internes ExtJS, suspendEvents | dette distincte | hors du défaut constaté, aucun test rouge | — | aucune (remarque) |
| 4.1 titre assurance / carnet | confirmé correct | — | cas 1 | — |
| 4.2 double mise à jour du titre | mineur | supprimée : resetTitle déplacé dans appliquerVenteRelue, showAssureContainerCore revenu à l'origine | — | faite |
| 4.3 comptant rappelé après assurance garde « VENTE ASSURANCE » | confirmé | défaut INTRODUIT par la 1re correction, reproduit (cas 2 rouge sur 8ce91be3a) | cas 2 | resetTitle(type) dans appliquerVenteRelue, pour tous les types |
| 5.2 vue chargée pendant la suspension non couverte | confirmé | cas 3 : suspension posée à l'arrivée des données de la vente ; vue remplie non dessinée (suspendu 1, bloc assuré 0), puis dessinée | cas 3 | test |
| 5.3 délai non mesuré depuis le clic | confirmé | chronomètre au clic, ms < 5000 vérifié | cas 3 | test |
| 5.6 « une seule fois » non exact | confirmé | occurrences = 1 exigé sur une ligne propre à l'exécution | cas 3, 4 | test |
| 5.7 nettoyage touchant les autres postes, orphelines | confirmé | signalements de la page marqués ZZE2E-<exécution> (requête interceptée), suppression de ces seules lignes et de leurs occurrences, orphelines non augmentées | fin | test |
| 5.8 type, 2e tiers payant | confirmé avec réserve | type 2 vérifié ; le complémentaire n'est rattaché que s'il est choisi : seul le principal est en base (vérifié) | cas 6 | test |

Résultats : nouveau test 21/21 sur la correction (build 09:48) ; sur 8ce91be3a : cas 2 et cas 4 en échec.
Ancien code 0422f57cd : titre, écran vide, quatre écrans fragiles en échec.
`gels-vente/test-assurance-mises-en-page-1212.js` : 1 échec (rafraichirColonnesReferenceTp, 4 mises en page) identique
sur 0422f57cd, préexistant.
