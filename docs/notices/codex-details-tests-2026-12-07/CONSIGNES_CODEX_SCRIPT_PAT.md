Relecture en lecture seule (aucune modification de fichier, aucune ecriture en base). Reponds en francais.

Fichiers relus :
- outils/scripts-manuels/correction_pat_detail_2026-12-07.sql ;
- outils/scripts-manuels/retour_correction_pat_detail_2026-12-07.sql ;
- l'entree correspondante de outils/scripts-manuels/LISEZMOI.md ;
- le test src/test/e2e/details/test-correction-pat-detail-0712.js.

Ces scripts sont lances a la main par l'utilisateur sur chaque base d'officine (MariaDB, client mariadb, fichier en entree).

1. Critere : fiche detail active, rattachee a sa boite, PAT = PAF actuel de la boite, PAT different de son PAF.
   - Est-il strict et juste ?
   - Faux positifs possibles, par exemple une boite dont le PAF egale par hasard le PAT d'un detail correct ?
   - Faux negatifs, par exemple une boite dont le PAF a change depuis ?
2. Correction :
   - L'atomicite est-elle assuree ?
   - Le script est-il idempotent ? Que se passe-t-il s'il est lance deux fois, ou en concurrence avec Prestige ?
   - Les declencheurs de t_famille (historique, dt_UPDATED, marquer_mois_modifie) : effets de bord ?
   - Compatibilite MariaDB / MySQL : UPDATE avec jointure, ON DUPLICATE KEY UPDATE avec VALUES(), CREATE TABLE IF NOT EXISTS dans un script ou des transactions implicites coupent la transaction.
3. Retour arriere :
   - Est-il juste et idempotent ?
   - Que se passe-t-il pour une fiche modifiee entre la correction et le retour ?
   - La suppression des lignes de sauvegarde est-elle sure ?
4. Le test dit-il ce qu'il pretend ? Un script fautif qui passerait ? Le nettoyage est-il complet ?
   - Il compare toutes les colonnes de t_famille sauf dt_UPDATED.
   - Il a ete eprouve sur un script au critere elargi, pris en defaut par 5 controles.

Pour chaque point : constat, gravite, fichier et ligne, test qui le montrerait.
