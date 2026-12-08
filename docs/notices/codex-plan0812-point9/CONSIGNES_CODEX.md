# Contre-vérification Codex : plan du 08/12, point 9 (une vente rappelée une seule fois, « Reprendre ici »)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Branche `PRES-/plan0812-point9-vente-unique`, comparée à sa base `d791dc7ab` : `git diff d791dc7ab...HEAD`.

## Besoin validé par l'utilisateur

- Deux onglets sont permis.
- Une même vente ne peut pas être rappelée deux fois, avec un message. Cela vaut entre deux onglets, deux
  navigateurs ou deux postes, même avec le même compte.
- Un onglet ou un poste qui plante libère la vente seul, après 2 minutes sans activité (signal).
- Un bouton « Reprendre ici » reprend une vente ouverte ailleurs. Il est réservé à un droit.
- Aucune fenêtre surgissante : la confirmation se fait dans le bouton.

## Ce qui a changé

- Écran (`saisie-vente.js`) :
  - un identifiant d'onglet est tiré à chaque chargement de page ;
  - il est envoyé dans l'en-tête `X-Prestige-Onglet` (`Ext.Ajax.defaultHeaders`) ;
  - `navigator.sendBeacon` le passe en paramètre `onglet`.
- Serveur (`VenteSaisieRessource.onglet` et `acteur`, `VenteSaisieService.Acteur`) :
  - `saisie_session` contient désormais la session HTTP, suivie de `#` et de l'onglet ;
  - `tenue()` compare la session et l'onglet ;
  - pour un appel sans onglet ou une vente tenue sans onglet, la comparaison porte sur la seule session (compatibilité).
- `EtatsSaisieVente` : droit `REPRENDRE_ICI` et geste `REPRENDRE_ICI`. Le geste s'applique à une vente en cours,
  le jour même, non tenue par l'écran qui le demande, et exige le droit.
- `VenteSaisieService` :
  - `reprendreIci` : l'état reste `EN_COURS`, le poste et la session passent au demandeur, le verrou historique
    `str_RAPPEL_PAR` est mis à jour et le geste est journalisé ;
  - `tenueAilleurs` : garde en lecture ;
  - `venteDeLaLigne`.
- `SalesRessource` : garde `refusTenueAilleurs` sur `add/item`, `update/item/vno`, le retrait de ligne
  (`vno` et `depot`), `remise`, `kit/ajouter` et les quatre clôtures. Le refus du rappel indique `reprendreIci`.
- Écrans :
  - `PendingCtr.onEdite` : bandeau avec le bouton « Reprendre ici » ;
  - `PrestigeSaisieVente.rappeler` : même bandeau ;
  - `VentesEnCoursSaisie` : bouton « Reprendre ici » sur une vente en cours, second clic pour confirmer.
- Migration `V8.3.4__vente_reprendre_ici.sql` : droit `P_VENTE_REPRENDRE_ICI`.
- Tests :
  - `EtatsSaisieVenteCoherenceTest`, étendu à 5 droits ;
  - `TenueSaisieCoherenceTest` (20 000 cas) ;
  - `src/test/e2e/vente/test-vente-rappel-unique-0812.js`.

## Questions précises (pour chaque point : fichier et ligne, introduit ou préexistant, gravité, scénario de test qui le prouverait)

1. Régressions de la tenue par onglet :
   - un écran légitime peut-il se voir refuser une écriture ou un signal ? Cas à examiner : rechargement de page
     (F5), retour de signal après une coupure (`SIGNAL_RETROUVE`), vente en dépôt (`VenteEnDepotCtr`, écran
     dépôt extension), prévente ;
   - appels hors `Ext.Ajax` (`fetch`, formulaires) ;
   - `interrompre` envoyé par `sendBeacon` ;
   - déconnexion ;
   - écran mobile ou point mobile money ;
   - sessions longues (troncature à 64).
2. Écritures d'une vente non gardées, depuis un écran dépossédé : client, ayant droit, tiers payant (`addtp`,
   `removetp`), `update/client`, `updatetypevente`, `net/*`, ligne comptant, routes du dépôt, JSP.
3. Concurrence :
   - « Reprendre ici » pendant une clôture de l'ancien écran ;
   - deux « Reprendre ici » simultanés ;
   - la garde `tenueAilleurs` est sans verrou : quelle fenêtre de course reste, et quelle protection la couvre
     (garde de clôture) ?
4. Libération après 2 minutes : les écrans dépossédés ne doivent plus prolonger la vente par leur signal. Ce
   comportement est-il garanti ?
5. Droits : `P_VENTE_REPRENDRE_ICI` est-il vérifié partout au serveur ? Les droits sont lus en session à la
   connexion : est-ce acceptable ? Le drapeau `reprendreIci` du refus est-il fiable ?
6. Journal de preuve : la chaîne d'empreintes reste-t-elle intacte ? La cause « AVANT poste » est-elle bien prise
   en compte ?
7. Les tests prouvent-ils vraiment ce qu'ils annoncent : oracles, nettoyage (journal chaîné), faux code qui
   passerait encore ?
8. Toute autre erreur : sécurité (identifiant d'onglet forgé), textes, règles de `CLAUDE.md`.

Retour : liste numérotée ; chaque point est classé confirmé, suspecté ou remarque.
