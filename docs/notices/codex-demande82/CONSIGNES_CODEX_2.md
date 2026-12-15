# Seconde relecture Codex : demande 82, corrections après ton premier retour

Lecture seule. Diff à relire : `git diff 838e4ddc8 217dbe4f3`. Ton premier retour : `docs/notices/codex-demande82/RETOUR_CODEX.md`.

1. La lecture `LOCK IN SHARE MODE` après l'échec de `INSERT IGNORE` règle-t-elle le faux 409 (test : 8 tours sur 8 en
   409 avant, 22/22 après) sans créer d'interblocage ni de régression ?
2. Le retrait du plafond de 1 000 000 en mode « ajouter » crée-t-il un risque (dépassement de `int_NUMBER`) que le
   mode « remplacer » n'avait pas déjà ?
3. Le test e2e remet-il désormais le paramètre et les lignes exactement à l'identique ?
Pour chaque point : constat, fichier:ligne, gravité, prouvé ou supposé. Réponds en français.
