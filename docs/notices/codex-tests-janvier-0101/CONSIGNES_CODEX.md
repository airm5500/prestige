Relecture courte, lecture seule, en francais. Ne modifie rien. Seul objet : `git diff` (trois tests e2e qui echouaient depuis
le 01/01/2027, sans changement du code de Prestige) :
- filtres : « Mois en cours » sans achat au 1er du mois, d'ou « Glissant 12 mois » ;
- ruptures : SEMOIS donne un seuil a tout produit vendu, d'ou un produit mis sans seuil puis remis ;
- TVA des bons : 2017 sortie de la liste des dix annees, d'ou N-9.
Verifie : un test ainsi corrige peut-il masquer un vrai defaut ? les donnees modifiees sont-elles remises, meme en cas d'arret ?
reste-t-il une dependance a la date ? fichier:ligne et gravite. Termine par FUSIONNABLE ou NON FUSIONNABLE.
