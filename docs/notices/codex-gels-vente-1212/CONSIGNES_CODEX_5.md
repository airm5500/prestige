# Contre-vérification, 5e passe (lecture seule) : touches perdues en début de ligne

Dépôt : `D:/projet/p3/gels-vente-1212`, branche `PRES-/gels-touches-debut-ligne-1212`. Revue de `eecae3cb7..HEAD`
seulement (`git diff eecae3cb7 HEAD`). Ne rien modifier, ne lancer ni base, ni serveur, ni navigateur, ni test.

Défaut corrigé (préexistant, déjà le 30/11) : après l'Entrée de la quantité, la quantité passe en lecture seule pendant
l'ajout (`attenteEcran`) et le curseur n'y revenait au produit qu'à la réponse (`focusProduitApresAjout`, 100 ms) ; les
premiers chiffres du CIP suivant, tapés entre-temps, étaient perdus.

Changements à relire dans `src/main/webapp/general/app/controller/VenteCtr.js` :
1. `curseurAuProduitPendantAjout` (appelé dans `addVenteVno` et `addVenteAssuarnce` après `selectionnerTexteEnvoye`) :
   hors « actuel », si le curseur est dans la quantité, il passe au produit (`combo.focus(true)`), et `_texteAjoutEnvoye`
   retient le texte envoyé ; sinon (douchette, ajout rejoué par la file) rien n'est retenu.
2. `entreeSurProduitEnvoye` (en tête de `onProduitSpecialKey`, après le test de la touche Entrée) : Entrée ignorée si
   un ajout est en cours et que le produit est vide ou contient encore le texte envoyé, ou si le produit est vide et
   que la fenêtre `_fenetreSecondeEntree` est ouverte (minuteur de 150 ms posé au début de `succesAjout`, via
   `ouvrirFenetreSecondeEntree`). But : la seconde Entrée de moaye ne repart pas en quantité ni au net.
3. `focusProduitApresAjout` : ne refait plus `focus(true)` si le curseur est déjà dans le produit et qu'il contient du
   texte (sinon les chiffres déjà tapés étaient sélectionnés puis remplacés).

Questions :
- Un code scanné ou tapé pendant l'ajout peut-il être perdu, ignoré ou envoyé deux fois (file `attendreCreationVente`,
  `ajoutsEnAttente`, `rejouerAjouts`, `saisieEnCours` dans `succesAjout`, liste du produit qui s'ouvre pendant l'ajout) ?
- Une Entrée légitime peut-elle être avalée à tort (demande du net, produit choisi dans la liste, refus d'ajout avec la
  boîte « Produit non ajouté », vente assurance, `onCurseurPerdu`, étiquette GS1) ? `_texteAjoutEnvoye` peut-il rester
  périmé et viser un autre ajout ?
- Chemin d'échec (`failure`, réponse refusée) : la reprise par la quantité reste-t-elle possible ?
- Mode « actuel » et « simple » : comportement inchangé ?

Tests modifiés :
4. `src/test/e2e/gels-vente/test-frappe-affichage-1212.js` : touches perdues bloquantes par défaut
   (`PERDUES_BLOQUANT=0` pour un constat) ; première touche de chaque nouvelle ligne mesurée à part (plafond
   `PLAFOND_PREMIERE`, 400 ms processeur ralenti 4 fois), le reste garde les plafonds. Ce découpage peut-il masquer une
   régression (en particulier celle du 02/12 : 15 à 22 mises en page par ajout) ?
5. `src/test/e2e/gels-vente/test-double-entree-quantite-1212.js`, cas A : la seconde Entrée tombe maintenant dans le
   produit ; contrôle « ignorée, ni seconde quantité ni net demandé ». Discriminant ?

Pour chaque point : Confirmé / Écarté / Suspecté, gravité, introduit ou préexistant, fichier:ligne. Retour en français,
contenu de ta réponse finale.
