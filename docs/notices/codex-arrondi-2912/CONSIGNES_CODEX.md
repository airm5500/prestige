# Relecture Codex : part du client des ventes liées (29/12)

LECTURE SEULE : ne modifier aucun fichier, ne lancer ni serveur, ni test d'écran, ni commande asadmin, ni écriture en base.
Répondre en français.

Règle voulue (retour du 03/12) : part du client et comptant imprimés = ceux de l'écran et de la caisse.
Net = part exacte + comptant exact, arrondi au plus proche à 5 F ; comptant arrondi au multiple de 5 supérieur ;
part du client = net - comptant. Défaut : le ticket assurance d'une vente liée arrondissait la part seule (4 930 au lieu de 4 925).

À relire : `git diff ade2affd6` et les fichiers non suivis (tests). Points à contrôler :
1. un endroit qui imprime ou certifie encore la part arrondie seule pour une vente liée ;
2. une régression pour une vente sans vente liée, un carnet, un différé, une part nulle, une annulation, une vente modifiée ;
3. le reçu certifié (RneVenteService) ;
4. la validité des tests (attendus indépendants du code, nettoyage, aucune impression, aucun appel réel à la FNE).
Hors sujet : la ponction, l'assurance double sans prix de référence.

Pour chaque point : fichier:ligne, scénario chiffré, gravité, introduit ou préexistant. Dire « rien » si rien.
