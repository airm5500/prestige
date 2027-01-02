- **`correctifs-affichage.js:969,1185,485`** — Le panneau parent passe de `minHeight: 570` à 260 px et épouse la zone disponible. Les deux onglets en bénéficient (`FamilleArticleStatVeto.js:4-10,109,356`).
- **`correctifs-affichage.js:1517-1530`** — Aucun impact identifié sur les autres écrans. Le thème était déjà globalement activé (ligne 1112).
- **`test-stat-famille-veto-0201.js:92-96,144`** — Réserve non bloquante : F vérifie les deux onglets, mais ne contrôle pas explicitement le TOTAL non docké de Comparaison (`ComparaisonFamillesVeto.js:15,205`).

Relecture statique uniquement, `git diff --check` réussi. E2E non exécuté.

**FUSIONNABLE**