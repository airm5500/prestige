Seconde relecture, lecture seule, du commit HEAD (base cdcb3f64e). Ton premier avis : docs/notices/codex-stat-veto-0201/RETOUR_CODEX.md.
Verifier seulement les corrections et leurs effets :
- B1 tri nullsFirst ; B2 `FlywayStartupBean.retirerVersionsRejouablesEnEchec` (seule 7.6.41.2203) et son test ;
- I1 articles sans famille comptes dans le total HT (LEFT JOIN, filtre ensuite) ; I3 contenu du PDF compare ; M2 droit accorde dans le try ;
- nouveau : parametre `cumul` (vrai par defaut ; l'ecran envoie faux car il n'affiche pas le cumul), montants negatifs, mois abreges.
I2 (modele PDF a 12 mois pile) est ancien : laisse, signale a l'utilisateur. I4 : la cle par code est propre au test.
Rendre : points classes avec fichier:ligne et scenario, puis FUSIONNABLE ou NON FUSIONNABLE. Court.
