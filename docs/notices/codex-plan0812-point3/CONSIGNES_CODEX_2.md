# Contre-vérification Codex n° 2 : plan du 08/12, point 3 (corrections) et pointage mobile par appareil

Lecture seule : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit, pas de `D:\CONF`. Réponds en
français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Changements à relire : `git diff 27d9dd2c0..HEAD` (branche `PRES-/plan0812-point3-pointages-retards`). Ton premier
retour est dans `RETOUR_CODEX_1.md`.

## A. Corrections faites après ton premier retour (vérifie qu'elles corrigent sans régression)
- Point 1 : garde de nuit habituelle de la veille prise en compte seulement si l'employé a pointé la veille au soir
  (`ClassementRetards.gardeCommencee`, `RhPointageServiceImpl.presences`, lecture des pointages dès la veille).
- Point 2 : horaire habituel par version datée (`V8.4.5` : colonne `depuis`, ligne marqueur jour 0) ; première version
  valable pour le passé, modification à partir du jour d'enregistrement, deux modifications le même jour : remplacement
  (`RegleRh.dateEffetHoraires`, `RhServiceImpl.enregistrerHoraires`, lecture de la version en vigueur).
- Point 3 : le rapport reprend la période du tableau chargé (`me.periodeTableau`), pas les dates saisies depuis.
- Point 4 : réponse tardive d'un rapport précédent ignorée.
- Point 12 : données d'essai insérées dans le `try`.
- Aussi : apostrophes JavaScript, colonne Employé `minWidth`, hauteur des fenêtres RH recalculée à l'ouverture.

## B. Nouveau besoin (retour de l'utilisateur, 09/12) : pointage mobile
« C'est l'appareil qui doit être enregistré : chacun peut avoir son propre téléphone pour badger, sinon on utilise un
terminal commun, on se connecte et se déconnecte pour badger à tour de rôle. Si le Sunmi P3 est déjà autorisé, on ne
demande pas de validation si 3 personnes s'y connectent. Ajouter une colonne adresse IP après l'appareil. »
- `MobileServiceImpl.enregistrerAppareil` : statut hérité des autres comptes du même appareil (`statutHerite`) ;
  `changerTerminal` : autoriser / retirer / réactiver vaut pour tous les comptes de l'appareil.
- `RhManager.js` : colonne « Adresse IP » (dernière adresse de connexion).
- Tests : `MobileAppareilCoherenceTest`, `plan0812/test-pointage-mobile-appareil-0812.js`.

## Questions (fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. Les corrections A sont-elles justes et complètes ? Nouveaux défauts (versions, gardes, fuseau, dates) ?
2. Pointage mobile : sécurité (un appareil autorisé donne-t-il trop ? identifiant d'appareil falsifiable, compte
   désactivé, « Déconnecter tous »), cohérence des statuts, régression du parcours existant (test `retours/test-mobile.js`).
3. Les tests prouvent-ils ce qu'ils annoncent ?
4. Règles de `CLAUDE.md`.

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
