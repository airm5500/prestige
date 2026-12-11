# Sonde des gels integree : compte rendu (10-11/12)

Branche `PRES-/sonde-gels-integree-d1373c`, essais sur domain6 (laborex_v1_db). Non fusionnee : accord de l'utilisateur attendu.

## Activation
`SONDE_GELS_ACTIF` (V8.5.1, defaut 0). A 0 : un seul appel `etat` au chargement, rien d'installe. A 1 : resume toutes
les 60 s et a la fermeture, ecrit dans `<domaine>/logs/sonde-gels-AAAA-MM-JJ.log` (une ligne JSON par envoi, 20 Mo par
jour, 30 jours). La touche reste sur la caisse (localStorage, 5 000 dernieres, bouton de la pastille) ; champs mot de
passe : aucun caractere garde.

## Cout mesure (seul sur le poste, Firefox, 6 tours alternes, 360 touches de chaque cote)
| | sans sonde | avec sonde |
|---|---|---|
| delai de frappe, mediane | 24 ms | 25 ms |
| mises en page par touche | 3 | 3 |
| cout propre par touche | — | 0,01 ms |
| envoi (appel) | — | 2 ms, asynchrone |
| sauvegarde locale 5 000 touches | — | 2 ms, au plus toutes les 10 s |
Un passage a 3 tours avait donne +3 ms (bruit : 0 a 6 tours, -1 ms au passage suivant).

## Tests
- Coherence `SondeGelsJournalTest` 9/9 : 5 000 resumes au hasard (graine fixe) ; tranches = total ; bornes ; rien de
  saisi (sentinelles injectees partout) ; chemin reduit ; plafond ; purge.
- Ecran `support/test-sonde-gels-1012.js` 29/29 : parametre 0 et 1 ; rapprochement caisse = fichier (tranches, total,
  pire, touches lentes une a une, gels un a un, somme des lignes = compteurs de la caisse) ; rien de saisi envoye ni
  ecrit ; mot de passe ; releve telecharge ; sendBeacon a la fermeture ; ergonomie 1280x600, 1366x768, 1920x1080
  (boutons du bas identiques avec et sans sonde, pastille ne recouvre rien) ; retour a 0 ; bilan (vente retiree, stock,
  aucun mouvement, parametre, lignes du fichier).
- Cout `support/test-sonde-gels-cout-1012.js` 20/20.
- Donnees en base : seul le parametre ; lu par `etat` et a chaque envoi (teste a 0 et a 1).

## Codex
Voir `RETOUR_CODEX.md` : 5 points confirmes et corriges apres un test qui echoue (chemin libre, adresse de la caisse,
plafond, purge) ou relecture (bornes des appels en cours, retour a 0) ; les autres ecartes ou acceptes avec raison.

## Suivi
- Chronometrage des gestionnaires d'ExtJS (sonde manuelle 1.5) non repris : cout par touche a mesurer a part.
- Pastille verifiee sur la vente seulement.
- Resume perdu si sendBeacon refuse (accepte).
