# Contre-vérification par Codex (3) : règlement carnet dépôt (montant inhabituel) et baisse de caution (13/12)

Lecture seule. Ne modifier aucun fichier, ne lancer ni build ni test d'écran. Diff : `git diff HEAD` et fichiers non
suivis du worktree `PRES-/ferke-data-2ef7cb` (MontantReglementCarnet.java, son test, deux tests e2e).

1. Demande de l'utilisateur : dans « Gestion carnet dépôt > Nouveau règlement », un versement saisi avec un zéro de
   trop (2 250 000 au lieu de 225 000) passait sans alerte, le solde étant plus grand. Ajouté : contrôle serveur
   `GET v2/carnet-depot/regler/{id}/controle?montant=` (règle `MontantReglementCarnet` : plus de 3 fois le plus gros
   des 20 derniers règlements, ou moitié du solde s'il y en a moins de 3) ; à l'écran, avis sous le montant et
   confirmation dans le bouton (« Confirmer … F », second clic) ; montant modifié entre-temps : nouveau contrôle.
2. Défaut trouvé par le test d'écran : baisser une caution (« -2000 ») était refusé par la caisse (« montant supérieur
   à 0 », règle G2 du 02/11) APRÈS que la caution eut été baissée et l'historique écrit. Corrigé : mouvement de caisse
   d'abord, en sortie pour un retrait (`MvtCaisseDTO.retraitCaution`, retenu pour le seul type « Versement caution ») ;
   refusé, la caution ne change pas (`addCaution`, `update`). `supprimerCaution` n'est PAS modifié (non prouvé).

Demandé : régressions (autres appelants de `createMvt`, de `ReglementService`, écran de caisse, ticket Z, balance),
sûreté du drapeau `retraitCaution` (peut-il être posé depuis une requête HTTP ?), cas manquants dans les tests,
cohérence avis / bouton / montant envoyé. Pour chaque point : fichier et ligne, gravité, introduit ou préexistant, test
qui le prouverait. Répondre en français.
