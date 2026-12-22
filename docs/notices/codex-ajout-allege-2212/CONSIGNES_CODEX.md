# Contre-verification : ajout d'un article allege (ecran de vente)

Lecture seule. Ne modifie aucun fichier, ne lance aucun test. Reponds en francais, court. Exigence de l'utilisateur :
aucune regression, c'est la vente.

## Correction (diff : docs/notices/codex-ajout-allege-2212/diff.patch, fichier VenteCtr.js)
- poserEnUneMiseEnPage : net a payer, remise (et part tiers payant) poses en une seule mise en page dans
  autoComputeNetVno et autoComputeNetAssurance ; la suite (complement, montant recu, detail) inchangee ;
- afficherContreIndications : le bandeau deja vide et cache n'est plus vide a chaque ajout (drapeau ciVide).

## Ce que je te demande
1. Regression possible : ordre des evenements change des champs, erreur dans setValue, mises en page deja suspendues par
   un appelant (enUneMiseEnPage, resetAll), filet des mises en page suspendues de app.js, hauteur de la grille
   (fitGridToPanel), paiement en deux modes, mobile money, vente rappelee, depot, bandeau detruit puis recree,
   passage alerte -> aucune alerte -> alerte, ExtJS 4 (update et hide sur un composant cache ou non rendu).
2. Le test vente/test-ajout-allege-2212.js prouve-t-il que l'ecran est le meme qu'avant ? Faiblesses ?
3. Pour chaque point : gravite, fichier:ligne, introduit ou preexistant, et s'il est BLOQUANT.
