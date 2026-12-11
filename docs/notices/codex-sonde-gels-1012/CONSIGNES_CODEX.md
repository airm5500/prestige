# Contre-vérification par Codex : sonde des gels intégrée (10/12)

Relecture **en lecture seule** de la branche `PRES-/sonde-gels-integree-d1373c` (partie de l'intégration `161bbc760`).
Ne rien modifier, ne rien écrire en base, ne lancer aucun serveur ni test d'écran. Rendre l'avis dans la réponse.

Voir le diff : `git diff 161bbc760..HEAD`.

## La demande

Gels de page de 1 à 5 s à la caisse 1 de moaye et de la capitale (Firefox). La sonde, jusqu'ici collée à la main dans
la console (`outils/diagnostic/sonde-gels.js` de la branche `claude/new-session-xm8ptu`), doit tourner en permanence :

1. chargée par Prestige sur toutes les pages, active seulement si un nouveau paramètre vaut 1 (défaut 0 : rien ne
   change) ;
2. résumé envoyé toutes les 60 s et à la fermeture (`sendBeacon`) à une ressource REST : poste, utilisateur, écran,
   touches par tranche de délai, touches lentes (heure, délai, champ, écran) **sans la touche ni aucun texte saisi**,
   gels (heure, durée, écran, chemins d'appel sans paramètres) ; le serveur écrit une ligne JSON par envoi dans
   `logs/sonde-gels-AAAA-MM-JJ.log`, taille plafonnée ; aucune donnée de patient, aucun secret ;
3. la touche elle-même reste sur la caisse (localStorage), téléchargeable par un bouton de la pastille ;
4. coût : pas plus de +2 ms par touche, l'envoi ne bloque jamais la page.

## Ce qui a été fait

- `V8.5.1__sonde_gels_parametre.sql` : `SONDE_GELS_ACTIF` créé à 0 s'il n'existe pas.
- `rest/SondeGelsRessource.java` : `GET v1/support/sonde-gels/etat`, `POST v1/support/sonde-gels` (session exigée ;
  paramètre relu à chaque envoi ; à 0, rien n'est écrit et la réponse arrête la sonde).
- `rest/service/impl/serveur/SondeGelsJournal.java` : ligne reconstruite champ par champ (liste blanche, nombres
  bornés, heure `hh:mm:ss`, champ = identifiant d'élément ExtJS à suffixe, chemin sans hôte ni paramètres, nombres de 3
  chiffres et plus remplacés) ; poste, utilisateur et navigateur fixés par le serveur ; 20 Mo par jour avec une ligne
  `plafond` unique ; fichiers de plus de 30 jours effacés.
- `general/resources/js/sonde-gels.js` + `general/index.jsp` (balise de script) : la sonde.

## Tests écrits

| Test | Ancien code | Nouveau code |
|---|---|---|
| `SondeGelsJournalTest` (cohérence sur 5 000 résumés tirés au hasard, graine fixe ; bornes ; plafond ; purge) | classe absente ; et, avec la première forme du filtre (identifiant libre), échec : « Espace » tapé passait dans `champ` | 5/5 |
| `src/test/e2e/support/test-sonde-gels-1012.js` (écran de vente au clavier : paramètre 0 et 1, rapprochement caisse = fichier, rien de saisi, touches locales et téléchargement, `sendBeacon`, ergonomie à 3 tailles, retour à 0, bilan) | `PrestigeSondeGels` absent : échec dès A | 28/28 |
| `src/test/e2e/support/test-sonde-gels-cout-1012.js` (coût, seul sur le poste) | — | voir le compte rendu |

## Ce qui est demandé

1. Relire le diff. Chercher en priorité :
   - toute voie par laquelle une touche, un texte saisi, un nom, un paramètre d'URL ou un identifiant de vente pourrait
     arriver dans le fichier du serveur (client **et** serveur) ;
   - une régression quand le paramètre vaut 0 (le script ne doit rien installer) ou quand il vaut 1 (chaînage des
     `XMLHttpRequest.prototype.open/send` avec `mesures-rum.js`, `alerte-horloge.js`, `sans-unload.js`) ;
   - un blocage possible de la page (envoi synchrone, `localStorage` trop gros, boucle) ;
   - le plafond du fichier, la purge, l'accès concurrent de plusieurs postes ;
   - la pastille : recouvre-t-elle un bouton du bas d'un écran ?
2. Relire les deux tests : prouvent-ils ce qu'ils disent (rapprochement ligne par ligne, rien de saisi, bilan) ?
   Un contrôle peut-il passer à tort ?
3. Pour chaque point : fichier et ligne, défaut **introduit** ou **préexistant**, gravité, et le test qui le prouverait.
