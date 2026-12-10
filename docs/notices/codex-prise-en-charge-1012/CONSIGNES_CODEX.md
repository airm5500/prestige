# Contre-vérification Codex : test « prise en charge totale » bloqué (10/12/2026)

Lecture seule. Ne modifie aucun fichier, ne te connecte à aucune base, ne lance ni Payara ni test d'écran. Réponds en
français ; ta réponse finale est enregistrée dans `RETOUR_CODEX.md` de ce dossier.

Branche `PRES-/prise-en-charge-totale-1012`, comparée à `origin/integration/recette-2026-10-29` (`git diff
origin/integration/recette-2026-10-29...HEAD`).

Constat : `prix-reference/test-prise-en-charge-totale.js` échouait (4/5) : après la vente 0, restée ouverte avec un
produit, `C.nouvelleVente` attendait 60 s le bouton « addBtn ». Une capture montre la fenêtre « Quitter la vente en
cours ? ». Cette fenêtre est voulue depuis le 25/11 (`saisie-vente.js`, `fenetreRetour`) ; le test date du 10/11.

Correction, dans les tests seulement :
- `prix-reference/commun.js` `nouvelleVente(p, choixSortie)` : si la fenêtre apparaît, elle répond « Abandonner la
  vente » (ou « Mettre en attente et quitter ») ;
- le test vérifie le bilan de la vente abandonnée.

À vérifier :
1. Le diagnostic est-il juste ? Le blocage peut-il venir d'un défaut de l'écran en prise en charge totale (vente à
   part client 0) plutôt que de la fenêtre ? Les autres sorties (attente) sont-elles touchées ?
2. La correction peut-elle masquer un défaut dans un des tests qui appellent `nouvelleVente` de ce module : un test
   qui attendrait que la fenêtre n'apparaisse pas, ou qui voudrait la tester lui-même ?
3. Le bilan de la vente abandonnée est-il juste (`[01]/0/0/0`, stock inchangé) au regard de ce que fait l'abandon
   (`VenteCtr.js` vers 5949, `ventestats/remove`) ?

Pour chaque point : fichier et ligne, gravité, et scénario précis d'un test qui le prouverait.
