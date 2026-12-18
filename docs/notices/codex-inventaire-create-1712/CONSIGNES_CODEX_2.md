# Seconde relecture Codex : corrections après la première contre-vérification (18/12)

Lecture seule : aucune modification, aucun commit, aucune écriture en base, aucun test lancé, aucune commande asadmin.
Ne pas ouvrir D:\CONF\LABOREX\CONF.

Contexte :
- première consigne : `CONSIGNES_CODEX.md` ;
- ton avis précédent : `codex.log` ;
- reconfirmation point par point et résultats : `RETOUR_CODEX.md`.

À relire : `git diff bacd65cd2..HEAD`.
- `InventaireServiceImpl.create` : les lignes sont construites depuis `stocks.values()`, et non plus par
  `stocks.get(produitId)` (ton point 4.4, prouvé par `test-inventaire-creation-identifiant-1712.js`).
- `test-inventaire-creation-evaluation-1712.js` : tes points 6.1 et 6.3 à 6.6.

Vérifier :
1. Le service :
   - le nombre retourné est-il toujours égal aux lignes insérées ?
   - l'ordre des lignes change-t-il quelque chose pour un appelant ?
   - un produit reçu deux fois sous des formes que SQL confond (« X » et « X ») donne-t-il une seule ligne ?
2. La sonde :
   - la transaction explicite (`START TRANSACTION` ; `FOR UPDATE` ; `COMMIT`) mesure-t-elle bien l'attente ?
   - l'étalonnage (verrou partagé de 1,5 s, lancé de façon asynchrone) prouve-t-il que la sonde voit un verrou ?
   - le calcul des fenêtres est-il juste (`UNIX_TIMESTAMP(NOW(6))` contre `Date.now()` du même poste) ?
3. Le nettoyage :
   - un inventaire qui n'est pas celui du scénario peut-il encore être retiré ?
   - les fiches désactivées sont-elles remises dans tous les cas, sauf un arrêt brutal ?
   - en cas d'arrêt brutal, le fichier de sauvegarde reste-t-il ?
4. Les connexions : l'horodatage réseau de `user/auth` ferme-t-il le faux succès signalé ?
5. Le test d'identifiant :
   - son nettoyage, son bilan ;
   - échoue-t-il pour la bonne raison sur le code d'avant le correctif ?

Pour chaque point, donner :
- le constat ;
- la gravité ;
- le fichier et la ligne ;
- « confirmé » ou « suspecté ».

Réponse en français, concise.
