# Seconde contre-verification : corrections apres RETOUR_CODEX.md (branche PRES-/plan-2312, base 613a6ea47)

Lecture seule, en francais, court. Ne reprendre que ces points ; pour chacun : corrige / pas corrige / nouveau defaut,
avec fichier, ligne et scenario concret.

1. EMP-01, EMP-02 : `ZoneGeographiqueServiceImpl.basculer`, `basculement.js` (variable `rechercheAffichee`).
2. UBI-01 : `FormatUbipharm.etablissementDe`. 3. TIK-01 : `GenerateTicketServiceImpl.exemplairesCombine`.
4. GRP-01 : `GroupeTierspayantRessource.tiersPayants` (500 au lieu d'une liste vide).
5. NOUVEAU, a examiner de pres : `bll/facture/reglementManager.java`. La procedure proc_populatestatreglementsociete contient
   un COMMIT ; elle etait appelee apres chaque facture, au milieu de la transaction. Elle est maintenant appelee apres la
   validation (`statistiquesDesReglements`). Et `makePartialInvoice` accepte un `int_PRICE_RESTE` vide en base.
   Un reglement qui passait avant peut-il etre refuse maintenant ? Une autre donnee vide ferait-elle echouer
   makeInvoice / makePartialInvoice sur une vraie base ? La statistique est-elle bien ecrite hors transaction ?
6. Tests `*-2312.js`, surtout `groupes/test-reglement-groupe-2312.js` : prouvent-ils ce qu'ils annoncent, restes possibles ?
