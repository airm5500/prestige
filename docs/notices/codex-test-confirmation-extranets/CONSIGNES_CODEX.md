# Contre-vérification Codex : bouton « Effacer les identifiants » des Extranets (test de confirmation)

Lecture seule : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit, pas de `D:\CONF`. Réponds en
français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Changement : `git diff origin/integration/recette-2026-10-29..HEAD` (branche `PRES-/test-confirmation-extranets`),
fichier `src/test/e2e/ergonomie/test-confirmation-couleur-0911.js`.

## Constat
Le test « Extranets, « Effacer les identifiants » : armé en rouge, texte blanc » échouait : le texte et la couleur ne
changeaient pas au clic. Diagnostic : le bouton est grisé tant qu'aucun identifiant n'est enregistré
(`ExtranetsGrossistes.js`, `effacer.setDisabled(!c.enregistre)`) ; les bases d'essai n'ont aucune ligne dans
`extranet_compte` ; le test cliquait donc un bouton grisé. Le code de l'application n'est pas modifié.

## Correction du test
- Vérifie que le bouton est grisé sans compte enregistré.
- Si le domaine dirige tous les extranets vers 127.0.0.1 (`extranet/garde-extranets.js`) et que TEDIS n'a aucun
  compte : insère un compte d'essai (mot de passe volontairement illisible, aucune connexion possible), vérifie
  l'armement rouge / texte blanc et le retour sans second clic, puis retire ce compte (dans le parcours et dans le
  `finally`). Sinon, l'armement est signalé « SAUTE ».
- Bilan : `extranet_compte` ajouté aux traces comparées avant / après.

## Questions (fichier et ligne, gravité, test qui le prouverait)
1. Le diagnostic est-il juste (le bouton grisé est-il le comportement voulu) ? Un défaut de l'application est-il
   masqué ?
2. Le compte d'essai peut-il provoquer un appel vers un vrai extranet, une alerte, un envoi au support, ou toucher un
   compte réel (suppression ciblée, cas où un compte existe déjà) ?
3. Le test prouve-t-il ce qu'il annonce ; le cas « SAUTE » peut-il masquer une régression ?
4. Règles de `CLAUDE.md` (pas de secret, données retirées, nettoyage par marque).

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
