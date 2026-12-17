# Contre-vérification : régularisation à date passée ouverte à l'administrateur et au pharmacien (17/12/2026)

Lecture seule : ne rien modifier, ne rien committer, ne rien écrire en base. Répondre en français.

Changement : `git diff origin/integration/recette-2026-10-29 HEAD` sur la branche `PRES-/regul-date-profils-1712` :
- `src/main/java/rest/HorlogeRessource.java` (méthode `regularisation`, nouvelle `libelleProfil`) ;
- `src/main/java/rest/service/impl/HorlogeVeille.java` (`regulariser` avec un détail tracé) ;
- `src/test/e2e/securite/test-horloge-regularisation-profils-1712.js` (nouveau), `test-horloge-regularisation-2411.js` (adapté).

Demande : super administrateur, administrateur et pharmacien peuvent ouvrir et fermer ; tous les autres profils
refusés (403), refus tracé ; chaque ouverture et fermeture tracée avec l'utilisateur, son profil et le poste ; blocage
sur heure fausse inchangé.

À vérifier :
1. Le contrôle `bll.userManagement.user.estAdminOuPharmacien` accepte-t-il exactement ces trois profils ? Cas d'un
   utilisateur à plusieurs profils, d'un profil désactivé, de « Pharmacien Assistant », d'un profil créé par
   l'officine et marqué P_PROFIL_PHARMACIEN, de l'utilisateur système « 00 ».
2. `libelleProfil` : le profil tracé est-il bien celui qui a donné le droit (utilisateur à plusieurs profils) ?
3. Un autre appelant de `HorlogeVeille.regulariser` (fermeture automatique, minuteur) cassé par la signature ?
4. Le texte tracé ne contient-il aucune saisie libre de l'utilisateur ?
5. Les tests : vrai chemin, contrôles suffisants, nettoyage limité à leurs données.

Pour chaque point : constat, gravité, fichier:ligne, « défaut prouvé » ou « suspicion ».
