Relecture seule, en francais, court. Ne modifie rien, ne lance aucun build ni test.
Objet : les corrections faites apres ta premiere relecture (RETOUR_CODEX.md du meme dossier), non committees.
Lis `git diff -- src/main` dans ce depot, puis le code autour. Fichiers : MotifVenteRessource, RneVenteService,
ClientServiceImpl, SuiviRne.js.
Cherche uniquement : regression introduite, interblocage ou attente longue (SELECT FOR UPDATE pendant un appel FNE),
transaction marquee en echec malgre le try/catch, avoir en double, lien d'assurance bloque a tort.
Pour chaque point : fichier:ligne, scenario concret, gravite, introduit ou preexistant. « Rien a signaler » si rien.
