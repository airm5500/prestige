# Seconde relecture : demande 89

Lecture seule, en français. Lis `CONSIGNES_CODEX.md` (règles) et `RETOUR_CODEX.md` (ton premier retour), puis vérifie
l'état actuel : `git diff 2da87acef` et fichiers nouveaux.

- Point 1 (course avec la suppression) : ligne lue en `LOCK IN SHARE MODE` après la réservation, dans `expliquer`.
  Cherche un interblocage avec `ecrireQuantitePointee`, `reserver` et `deleteBonLivraison`.
- Point 4 (clé rejouée sur un autre BL) : `blId` dans la réponse gardée, comparé dans `repondreUneFois`.
- Points 5 à 7 : tests durcis.
- Point 2, non corrigé : aucun écran n'appelle le mode `disable` de l'ancienne JSP ; une explication sans ligne n'est
  jamais lue (jointure). Point 3, non corrigé : règle existante de toutes les routes mobiles.
- Nouveau : colonnes nommées dans `ExplicationsBl` ; fenêtre « Détails » élargie quand il y a des explications
  (`EtatControleManager.js`, `montrerExplications`).

Pour chaque point : résolu ou non. Puis les défauts nouveaux seulement, avec gravité, fichier, ligne et scénario.
Termine par un avis global.
