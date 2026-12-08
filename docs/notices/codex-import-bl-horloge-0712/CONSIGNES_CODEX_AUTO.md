# Contre-verification par Codex : similarites verifiees d'office a l'ouverture (07/12, suite)

Relecture EN LECTURE SEULE des modifications non commitees de la branche PRES-/import-bl-horloge-0712 (`git diff`).
Ne rien modifier, ne rien ecrire en base, ne lancer aucun test d'ecran ni serveur.

Demande de l'utilisateur : « Active les similarites automatiques a l'ouverture » de la fenetre de reconciliation d'un BL.
Mesure prealable (laborex_v1_db, 22 596 produits, seule sous le verrou global) : ~3,5 ms par ligne, 45 lignes 0,18 s,
200 lignes 0,7 s (sans similarites : 4-5 ms quelle que soit la taille).

Modification : `ReconciliationPanel.js`, a l'affichage (`afterrender`), `me.verifier(true)` au lieu de `me.verifier(false)`
(masque « Vérification des similarités... » sur la grille, `verifie = true`, badges vert / « À vérifier », « Cocher les
conformes » actif). Le bouton « Vérifier les similarités » reste pour relancer.

Tests :
- `test-ug-filtre-reconciliation-0712.js` : controles ajoutes (verifie sans clic en < 5 s, badges verts A/B/C/E,
  « Cocher les conformes » actif) : 39/45 sur l'ancien code (6 echecs), 45/45 apres.
- `test-reconciliation-similarites-0312.js` : l'ouverture attendait l'absence de badges et les boutons inactifs ; il
  attend maintenant les badges de chaque ligne et « Cocher » actif / « Créer les produits cochés » inactif : 58/58.
- `retours/test-reconciliation-desactives.js` : attendait l'ancienne fenetre « code CIP » (remplacement du CIP),
  supprimee par le point 1 du 07/12 (le code s'ajoute, confirmation dans le bouton). Ajuste : bouton « Confirmer :
  ajouter le code 9999999 ? » sans fenetre, sans second clic rien n'est ecrit (CIP et t_famille_grossiste) : 13/13.
- Sans changement : association 20/20, 0911 21/21, 1311 23/23.

Questions : regression possible (reouverture d'une reconciliation sauvegardee, grand BL, erreur serveur pendant la
verification, fenetre fermee avant la reponse, modification de TVA pendant la verification, cases cochees avant la
reponse, creation en masse) ? Les tests prouvent-ils ce qu'ils disent ? Liste numerotee : fichier et ligne, gravite,
introduit ou preexistant, scenario concret. « aucun point » s'il n'y a rien.
