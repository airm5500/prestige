# Relecture 5 (lecture seule) : `git diff 0180bb50b` et le commit 0180bb50b

1. Fenetre « Sous seuil, a decider » (`SousSeuilFenetre.js`, `SousSeuilADeciderService`, `SousSeuilADecider`,
   `SousSeuilADeciderRessource`, `SuggestionImpl.creerDepuisSousSeuil`, fin de `vente-theme.css`) : message au-dessus des
   boutons, en-tetes alignes, filtre par raison, case de l'en-tete = toutes les pages, envois de 200 a la suite,
   « Remettre » cree une nouvelle suggestion manuelle par grossiste (avant : ajout a la suggestion automatique).
   Verifier : regressions pour les autres appelants (tableau de bord, mobile), concurrence, transaction, selection qui
   agirait sur des produits non voulus, produit qui serait commande deux fois, performances, HTML non echappe.
2. Commit 0180bb50b : points de RETOUR_CODEX_4 (code du detail deja pris chez un grossiste, `is_Process` dans
   `TauxTvaBl.oublier`, mise a jour par fichier de `familleManagement`).
3. Faiblesses de `suite2712/test-sous-seuil-selection-2812.js` et de `reappro/test-sous-seuil-a-decider-0912.js`.

Pour chaque point : fichier et ligne, scenario, gravite, introduit ou preexistant, test. En francais, court. Ne rien modifier.
