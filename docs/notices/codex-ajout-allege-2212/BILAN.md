# Ajout d'article allege (vente) : bilan

Branche `PRES-/ajout-allege-2212`, base 4ed97a21f, non fusionnee.

- Avant : 5 mises en page par article ajoute au comptant. Apres : 3 au plus.
- `vente/test-ajout-allege-2212.js` : ancien code 42 reussis, 4 echecs (le nombre de mises en page) ; nouveau 57/57 : net, remise
  et part assurance = reponse du serveur = lignes en base ; ecran identique a l'ancien, element par element.
- Contre-indications (bandeau touche par l'allegement) : 50/50 sur l'ancien et le nouvel ecran.
- Touches au debut d'une vente, caisse ouverte : 7/7 sur les deux.
- 17 autres tests de vente passent.

Echecs identiques sur l'ancien code, donc sans lien :
- `test-une-ligne-cochee` : part client 340 au lieu de 345 attendu, et 6 controles lies ;
- `test-mises-en-page-cloture-1112` : clic sur « Nouvelle vente » sans effet ;
- `test-assurance-mises-en-page-1212`, etape 6 (reprise d'une vente en attente) : 1 echec, 2 sur l'ancien code.

Codex : suspicion preexistante, non traitee : une reponse tardive du calcul du net pourrait s'afficher sur la vente suivante.
