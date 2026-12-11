# Contre-vérification Codex : plan du 08/12, point 2 (Espace produit, filtre laboratoire / gamme)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Modifications non committées du worktree (`git diff` et fichiers non suivis) sur la base `d791dc7ab`.

## Besoin validé par l'utilisateur
- Page publique `security/espace-produit.html` (servie en local, ouverte sans connexion depuis l'écran de connexion).
- Interrupteur [Laboratoire | Gamme] et un seul sélecteur pour filtrer ; laboratoire (ou gamme) seul suffit ; texte et
  laboratoire combinables ; aucune colonne ajoutée.
- Rappel « 312 produits Sanofi, 50 premiers affichés » (vrai total renvoyé).
- Lien « Voir tous les produits du laboratoire X » quand le texte correspond à un laboratoire.

## Ce qui a changé
- `EspaceProduitRessource` : `recherche` (labo, gamme, mode ; total réel, recap, suggestion ; paramètres numérotés
  à la suite), `groupes` (nouvelle route publique), `recapitulatif`, `parametre`.
- `AuthenticationFilter` : `v1/espace-produit/groupes` public.
- `espace-produit.html` : interrupteur, sélecteur, suggestion, rappel.
- Tests : `EspaceProduitGroupeCoherenceTest`, `src/test/e2e/espace-produit/test-filtre-laboratoire-gamme-0812.js`.

## Questions (pour chaque point : fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. Les produits et totaux sont-ils justes (produits à plusieurs stocks actifs, statuts des labos `ENABLE`/`enable`,
   labo désactivé, combinaisons texte / DCI / labo / gamme) ?
2. Sécurité de la route publique : injection (nom de table, LIKE), volume servi, données exposées.
3. Non-régression de la recherche existante (texte, DCI, messages, compteur, 50 lignes).
4. Ergonomie et comportement de l'écran (clavier, listes, effacer, changement d'interrupteur, courses de requêtes).
5. Performances (COUNT, sous-requêtes de comptage par groupe).
6. Les tests prouvent-ils ce qu'ils annoncent ?
7. Toute autre erreur : règles de `CLAUDE.md`.

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
