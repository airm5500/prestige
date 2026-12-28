**Avis : ne pas appliquer en production en l’état.** Relecture statique uniquement, aucune requête exécutée.

### Critiques

- **Clôture, l. 67–84 — Clôture sans sauvegarde possible.** Si le `REPLACE` échoue et que le client poursuit le `source`, les deux `UPDATE` puis le `COMMIT` peuvent passer. Avoirs effacés sans restauration possible. Imposer `--abort-source-on-error` et gérer le `ROLLBACK`.
- **Annulation, l. 13–26 — Écrasement de modifications ultérieures.** Seul l’en-tête est contrôlé. Une quantité corrigée après clôture sera écrasée si la date de clôture reste identique.
- **Annulation, l. 8, 16, 18–27 — Restauration massive par défaut.** Lancer le fichier tel quel rouvre toutes les ventes admissibles, sans simulation. Une chaîne composée uniquement d’espaces peut également être assimilée à une chaîne vide selon la collation.

### Élevés

- **Clôture, l. 25, 34 — Exclusion silencieusement ignorée.** `@GARDER = 'REF1, REF2'` clôture `REF2`. Même risque avec une faute de frappe. Aucun contrôle des références introuvables.
- **Clôture, l. 58, 67–73 ; annulation, l. 19–25 — Sauvegardes mélangées.** Après réouverture puis nouvelle clôture avec des lignes différentes, `REPLACE` écrase certaines sauvegardes et conserve les anciennes. L’annulation restaure les deux générations. Les `MAX()` peuvent aussi reconstruire un en-tête incorrect.
- **Clôture, l. 34–39, 65–83 — Sélection avant transaction.** Une vente annulée entre la sélection et l’écriture peut néanmoins être clôturée. Même problème pour l’annulation, l. 13–18.

### Moyens

- **Clôture, l. 76–79 — Divergence Java, l. 3434–3452.** Java filtre sur `b_IS_AVOIR` et fixe le servi à la quantité achetée. Le SQL filtre sur `int_AVOIR > 0` et additionne. Exemple : acheté 5, servi 4, dû 2 → servi 6. Une vente mixte positive/négative peut aussi conserver une ligne d’avoir sous un en-tête clôturé.
- **Annulation, l. 19–22 — Retour incomplet.** `avoir_servi` sauvegardé mais jamais restauré. C’est volontaire compte tenu du déclencheur, mais l’état initial n’est donc pas intégralement récupéré.

### Points vérifiés

- **Simulation :** aucune écriture métier identifiée. Tables temporaires uniquement. Attention toutefois au `START TRANSACTION` l. 65, qui valide une éventuelle transaction préexistante dans la session.
- **DDL :** aucune rupture de la transaction propre au script. Le `CREATE TABLE` permanent précède le `START TRANSACTION`.
- **Stock et ventes mensuelles :** aucune modification directe du stock. La mise à zéro de `int_AVOIR_SERVED` neutralise correctement le déclencheur connu à la clôture.
- **Second passage immédiat :** sans réouverture ni modification intermédiaire, les ventes déjà clôturées sont bien exclues.

Référence : [documentation du client MariaDB](https://mariadb.com/docs/server/clients-and-utilities/mariadb-client/mariadb-command-line-client).