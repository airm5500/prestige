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

## Seconde relecture (codex-2.log)

| Point Codex 2 | Avis Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1.1 / 1.2 titre après relecture | confirmé corrigé | — | cas 1, 2 | — |
| 1.3 / 1.4 / 1.6 prévente, devis, différé | faux positif | d'accord | — | — |
| 1.5 titre des ventes en dépôt (VenteEnDepotCtr) | confirmé, préexistant | contrôleur distinct, hors du défaut constaté ; signalé à l'utilisateur, non corrigé ici | — | aucune |
| 1.7 réponses réseau inversées | suspecté, préexistant | non reproduit | — | aucune |
| 1.8 double application des libellés | mineur | sans effet visible (une mise en page) | — | aucune |
| 2.1 / 2.2 exception, compteur final | confirmé corrigé | — | cas 4 | — |
| 2.4 arrêt définitif après dix échecs | confirmé | défaut introduit en 41469d89a : reproduit (cas 8 rouge : 8 échecs, puis suspension non reprise) | cas 8 | compte remis à zéro par un relevé sain ; après 10 échecs de suite, une tentative toutes les 30 s ; plus d'arrêt |
| 2.5 contexte ExtJS resté « en cours » | confirmé (simulation) | FAUX POSITIF dans l'application : correctifs-affichage.js (point 4) libère déjà le contexte, relance la mise en page et remonte « Mise en page bloquée puis rétablie » ; vérifié dans le navigateur (contexte libre, incident en base) ; la détection ajoutée un temps a été retirée (doublon) | cas 7 (non-régression) | aucune |
| 3.3 marque coupée par la troncature | confirmé | marque placée en tête du message | — | test |
| 3.4 a/b écritures asynchrones, orphelines | suspecté | relecture jusqu'à stabilité ; occurrences vérifiées par identifiants des incidents du test | fin | test |
| 3.4 c interceptions après le chargement | confirmé, portée | noté dans l'en-tête du test | — | — |
| 3.6 filtre large, assure 0, même composant | suspecté | filtre sur ventestats/ ou lgPREENREGISTREMENTID exact ; assure = 0 exigé ; même id de composant exigé | cas 3 | test |
| 3.9 pile non vérifiée, try/finally | confirmé | stack_extrait vérifié en base ; try/finally | cas 4 | test |
| 3.10 point d'injection atteint | confirmé | exception et point d'injection exigés | cas 5 | test |

Résultat : 27/27 sur la build 10:10. Cas 8 rouge sur 41469d89a.
