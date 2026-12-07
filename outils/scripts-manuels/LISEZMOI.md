# Scripts à lancer à la main

Ces scripts ne font plus partie des mises à jour automatiques (Flyway) : ils sont trop longs sur les grosses bases
et bloquaient le démarrage de Prestige. Ils se lancent à la main, en dehors des heures d'ouverture.

## rattrapage_cloture_inventaire_rest.sql (ancienne migration V6.9.36)

Rétablit les quatre écritures perdues par les clôtures d'inventaire REST avant le 13/09/2026 : mouvement du jour,
instantané, date du dernier inventaire et stock par type. Détail en tête du script.

- **Quand le lancer** : une seule fois par officine, si elle a clôturé des inventaires entre le 01/08/2026 et le
  13/09/2026. Une base qui l'a déjà reçu par Flyway (ligne `6.9.36` dans `flyway_schema_history`) n'a rien à faire.
- **Avant** : sauvegarde de la base, puis voir ce qui sera rattrapé avec
  `src/main/resources/db/rattrapage/audit_cloture_inventaire_rest.sql`.
- **Lancer** : `mariadb <base> < rattrapage_cloture_inventaire_rest.sql`, Prestige arrêté ou hors ventes.
- **Rejouable** : une deuxième exécution ne réécrit rien.
- **Vérifier** : `SELECT * FROM rattrapage_cloture_inventaire ORDER BY dt_RATTRAPAGE DESC;` — une ligne par
  inventaire rattrapé, avec le nombre de mouvements, d'instantanés, de dates produit et de stocks par type écrits.

## desactiver_menus_plus_utilises.sql (décision du 06/12/2026)

Désactive les 27 entrées de menu qui pointent vers des écrans retirés de Prestige (constat du validateur de
production : un clic ouvre une vue inconnue). Liste en tête du script, reconnue par le composant de l'entrée.

- **Quand le lancer** : une fois par officine, à la main ; ce n'est pas une migration Flyway.
- **Avant** : sauvegarde de la base.
- **Lancer** : `mariadb <base> < desactiver_menus_plus_utilises.sql`. Les menus se rechargent à la connexion suivante.
- **Ce qu'il fait** : statut `enable` → `disable` dans `t_sous_menu`, rien d'autre. Rien n'est supprimé (ni l'entrée,
  ni les droits des profils).
- **Rejouable** : une deuxième exécution ne change rien.
- **Vérifier** : le script affiche `encore_actives = 0`, puis la liste des entrées désactivées
  (`desactivation_menu_plus_utilise`).
- **Retour arrière** : `mariadb <base> < retablir_menus_plus_utilises.sql` remet le statut d'avant aux seules
  entrées tracées.

## correction_pat_detail_2026-12-07.sql (PAT des fiches détail)

Jusqu'au correctif du 07/12/2026, « Créer le détail » enregistrait comme PAT du détail le PAF de la **boîte**, non
divisé par la contenance. Exemple : un détail à PAF 428 gardait un PAT de 3000. Le script remet PAT = PAF sur ces
fiches seulement. Décision de l'utilisateur : PAF et PAT ne sont pas indépendants.

- **Fiches corrigées.** Le critère est strict, toutes les conditions sont exigées :
  - la fiche est un détail actif, rattaché à sa boîte ;
  - son PAT est égal au PAF actuel de sa boîte ;
  - son PAT est différent de son propre PAF.

  Les autres écarts PAT / PAF ne sont pas touchés. Le critère ne prouve pas l'origine d'un écart. Un détail créé
  avec ce défaut, mais dont la boîte a changé de PAF depuis, n'est pas retenu ; la copie de travail en compte un,
  8537521D.
- **Quand le lancer** : une fois par officine, hors ventes, après la mise à jour qui contient le correctif.
- **Avant** : faire une sauvegarde de la base. Le script commence par un aperçu : CIP, produit, PAF, PAT actuel,
  PAT après, boîte et contenance.
- **Lancer** : `mariadb <base> < correction_pat_detail_2026-12-07.sql`. Le script :
  1. sauvegarde les anciennes valeurs dans `sauvegarde_pat_detail_20261207` ;
  2. fait la correction dans une transaction ;
  3. affiche le nombre de fiches corrigées, puis le nombre de fiches encore visées, qui doit être 0.
- **Traces** : chaque fiche corrigée reçoit une ligne dans `t_famille_history` et la date du jour en `dt_UPDATED`.
  Ce sont les traces habituelles d'un changement de prix.
- **Rejouable** : une deuxième exécution ne trouve plus rien et n'écrit rien.
- **Retour arrière** : `mariadb <base> < retour_correction_pat_detail_2026-12-07.sql`.
  - Il remet l'ancien PAT des fiches encore dans l'état laissé par la correction, puis retire leurs lignes de la
    sauvegarde.
  - Une fiche dont le PAT ou le PAF a changé depuis la correction n'est pas touchée ; elle reste listée à la fin.
    Le retour ne contrôle que ces deux prix : un autre changement (statut, boîte) n'empêche pas la remise.
  - Il est rejouable sans effet.

## Autres scripts lourds encore dans Flyway

Gardés dans les mises à jour automatiques (choix du 08/11) ; à sortir de la même façon si un poste bloque :

| Script | Ce qu'il fait | Poids |
|---|---|---|
| V6.9.101 | met à jour `t_order_detail` et `t_famille` (prix de vente absents des commandes) | lourd |
| V6.9.132.2, V6.9.151 | index sur `hmvtproduit` | moyen |
| V6.9.23, V6.9.43, V6.9.56, V7.0.8, V7.2.35 | index sur `t_preenregistrement` | moyen |

## Réglage Flyway

`cleanOnValidationError` est désormais à `false` (`FlywayStartupBean`) : une erreur de validation ne doit jamais
pouvoir vider la base.
