## Défauts relevés

1. **Gravité élevée — Une assurance déjà prioritaire peut être remplacée si son nom est absent.**  
   `PrixReferenceServiceImpl.java:277,306-308` — **Préexistant sur `/premier`, repris dans le nouveau contrôle `/parts`.**  
   Si l’assurance A est marquée et que `strNAME` est vide et `strFULLNAME` nul, `dejaMarque` vaut `null`. Ces deux colonnes sont facultatives (`TTiersPayant.java:105-108`). L’aperçu de B est accepté et `/premier` peut remplacer A, avec une modification possible des montants. Il faut dissocier la détection du conflit du libellé utilisé pour le message.

2. **Gravité moyenne — Le nouveau 400 de `/parts` est ignoré par la caisse web.**  
   `VenteCtr.js:11292-11299,11320-11354` — **Régression d’intégration introduite par le changement REST, gestionnaire web préexistant.**  
   Lorsque B passe déjà en premier, `annoncerParts` reçoit désormais un 400 sans gestionnaire `failure`. La question générique reste affichée et Entrée déclenche quand même `/premier`. Le caissier ne découvre le motif qu’après confirmation. Le PUT refuse correctement, donc aucune écriture supplémentaire dans ce scénario.

3. **Gravité moyenne — La caisse annonce un net recalculé alors que le calcul a échoué.**  
   `VenteCtr.js:11418-11425,11467-11474` — **Préexistant.**  
   Pour `/premier` comme pour la saisie, `result.msgNet` est ignoré. Le message de réussite annonce le recalcul avant même de vérifier `result.net`. Une nouvelle tentative automatique est bien déclenchée, mais le premier message est trompeur si le calcul échoue.

4. **Gravité moyenne — Le test E2E peut masquer une anomalie de persistance de `/premier`.**  
   `test-mobile-parts-premier-2612.js:60-65` — **Introduit dans le test.**  
   Le test appelle `C.netServeur` avant de contrôler les montants en base. Or cet appel recalcule et persiste les parts (`SalesNetComputingServiceImpl.java:401-424`). Si `/premier` renvoie les bons montants sans les enregistrer correctement, ce second calcul peut réparer la base et faire passer le test. Il faut lire la base avant cet appel.

5. **Gravité faible — Les 5 000 cas simulés surestiment la couverture des montants.**  
   `PrixReferencePremierMobileTest.java:84-93,124-128,206-230` — **Introduit dans le test.**  
   Le générateur crée une à quatre assurances, mais la demande contient systématiquement les deux mêmes comptes. Le faux calculateur ignore cette incohérence et fabrique les parts à partir de la marque. Le vrai service renvoie une liste vide lorsqu’un compte de la vente manque (`SalesNetComputingServiceImpl.java:226-230`). Ces cas vérifient utilement les refus, mais ne démontrent pas la conservation des montants.

## Verdict

**Fusion déconseillée en l’état.**

Le diff ne modifie aucune formule de calcul. `/premier` reprend correctement le mécanisme de restitution des parts de la saisie, et le nouveau `msgNet` sur exception ne divulgue pas de détail technique.

Je corrigerais avant fusion le défaut nº 1, la gestion du 400 côté web et l’ordre des vérifications E2E. La conservation des montants n’est pas suffisamment garantie par les tests proposés.

Relecture exclusivement statique du diff, des deux fichiers non suivis et des appelants concernés. Aucun test lancé, aucun fichier modifié.