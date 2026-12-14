# Contre-vérification n° 2 : « --unbuffered » sur le client mariadb (commit 7aa9e902e)

Tu ne modifies aucun fichier du code ni des tests. Tu écris seulement ton retour dans
`docs/notices/codex-lectures-sures-1312/RETOUR_CODEX_2.md`.

## Changement à relire
- `src/test/e2e/outils/lecture-sure.js` : `avecUnbuffered(args)` ajoute `--unbuffered` à tout appel du client mariadb
  passé par l'enveloppe (lecture comme écriture), après les options `--defaults-*` / `--no-defaults` de tête, sauf s'il
  porte déjà `--unbuffered` ou `-n`.
- Motif : mesure de la session inventaire, le client perd parfois toute sa sortie (11 sur 400 sans, 0 sur 1 200 avec).
- Tests : `test-lecture-sure-simulee.js` (dernier cas), `test-lecture-sure.js` (client brut avec et sans l'option).

## À vérifier
1. L'option ne change rien à la sortie rendue (formats -sN, -s, --raw, -e, entrée standard, Buffer, résultat vide,
   écriture suivie d'une lecture) : compare avec et sans, en LECTURE SEULE.
2. Placement : `--defaults-file` / `--defaults-extra-file` doivent rester le premier argument ; cas d'arguments non
   textuels, d'appels sans tableau, d'un `-n` qui serait une valeur d'option et non l'option.
3. Effet sur l'enveloppe d'accents (`adaptations-windows.js`) posée dessous.
4. Rejoue : `node src/test/e2e/outils/test-lecture-sure-simulee.js`, `node src/test/e2e/outils/test-relance-sql.js`,
   `node src/test/e2e/outils/test-nettoyage-robuste.js`, et `LECTURES=1000 node src/test/e2e/outils/test-lecture-sure.js`
   (base laborex_v1_db, lecture seule). `NODE_PATH=D:\outils-e2e\node_modules`.

## Interdits
- Domain9 (port 16090) et la base capitale : une campagne du validateur y tourne. Aucun test d'écran.
- Aucune écriture en base, aucune mesure de temps, ne pas ouvrir `D:\CONF\LABOREX\CONF`.

Pour chaque point : constat, preuve (commande et sortie), gravité, défaut confirmé (test qui échoue) ou suspecté.
