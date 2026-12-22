# Contre-verification (lecture seule) : deux regles d'assurance actives par defaut

Arbre D:/projet/p3/pec-2212 (branche PRES-/prise-en-charge-defaut-2212, base c7741a642). Ne modifie rien, ne lance rien, ne lis
aucune configuration hors du depot. Decisions de l'utilisateur : KEY_PRISE_EN_CHARGE_TOTALE a 1 (avec confirmation a la caisse)
et KEY_PRIX_REF_BASE_PAR_TP a 1, desactivables. Migrations V8.9.8 et V8.9.9 ; le code Java et l'ecran ne changent pas.
Les deux codes existent depuis novembre mais les parametres etaient a 0 : ils s'activent maintenant partout.

Cherche ce que l'activation peut casser :
1. chaque lecteur de `calculationBasePrice`, `taux_produit` (Rate, base_ligne), `tp_premier_id` : ticket, ticket combine, reedition,
   facture et releve d'organisme, controle des bons, statistiques, mobile, annulation, bascule assurance / comptant, reprise d'une
   vente en attente, prevente : parts identiques partout ?
2. ventes en cours ou en attente au moment de l'installation, vente close reeditee : montants inchanges ?
3. somme des parts <= prix de la ligne, client jamais negatif, plafonds, quantite > 1, remise, trois organismes, les deux regles
   ensemble sur la meme ligne ;
4. vente assurance SANS prix de reference : strictement identique (exigence de l'utilisateur) ; carnet et comptant aussi ;
5. migrations rejouables, un parametre remis a 0 par l'officine le reste.
Pour chaque point : gravite, fichier:ligne, scenario chiffre, introduit par l'activation ou preexistant a 0. Verdict. En francais.
