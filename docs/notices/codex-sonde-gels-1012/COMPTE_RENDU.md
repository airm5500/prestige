# Sonde des gels : contre-verification Codex du 10/12 et suites

Corriges (prouves par un essai qui echouait sur la version 1.4, puis passe en 1.5, Prestige domain11) :
1. Mot de passe garde dans le releve (securite) : caracteres d'un champ password remplaces par un point.
2. Gestionnaires inscrits par control() avant la sonde (specialkey quantite/produit...) non chronometres : leur fireFn
   est chronometre, listener.fn garde l'original (retrait d'ecouteur intact). Essai : 1200 ms nommes
   « VenteCtr.essaiLentSonde », et onQtySpecialKey apparait.

Non corriges (non prouves, limites connues ou ajouts) : delai de touche arrete a l'image suivant le traitement (rendu
differe vu par le detecteur de gels), veille systeme, fenetre breve a la duplication d'onglet, effacer() par onglet,
plafonds secondaires, defilement/impressions/erreurs JS non releves, portee @match voulue.
Essais de non-regression : telechargements (clic / Maj+clic), onglets dupliques, page cachee et demarrage : au vert.
