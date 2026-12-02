# Points à tester après la mise à jour du 02/12/2026 (paquet `01c4b6743`)

Paquet : `prestige-officine-2026-12-02-01c4b6743.war`, avec son `.sha256` et son `LISEZMOI.md`, dans
`D:\projet\p3\wars-session-principale`. Branche `integration/recette-2026-10-29`, tête `01c4b6743`. Il remplace le
paquet `b0ff65e4d` : il y ajoute la fin de l'import de BL en masse et l'entrée en stock de plusieurs BL.

## 1. Juste après l'installation

- **Empreinte du WAR** : `248adf4cd218ccc274483d7c734cd73b10897113247363b540525f6ce5d59b22`, à comparer avec le
  fichier `.sha256`.
- **Migrations** : dans `flyway_schema_history`, aucune ligne avec `success = 0`, et la version `8.0.2` doit être
  présente. Attendre la ligne `Flyway migration completed` : le premier démarrage dure plusieurs minutes.
- **Politique de sécurité** : la date de `granted.policy` doit être celle du jour. Sinon, les nouveaux services
  renvoient une erreur 500 « Client not authorized ».
- **États PDF** : les 12 jrxml doivent être copiés dans `D:\CONF\LABOREX\REPORTS`.
- **Heure du serveur** : elle doit être juste, car les opérations datées dans le futur sont refusées.

## 2. À l'ouverture, au comptoir

- La connexion sur chaque poste.
- Une vente au comptant avec ticket, sur un poste et sur un terminal SUNMI. L'ajout d'un produit et la clôture doivent
  rester rapides : sur le poste de développement, environ 0,2 s par ajout et 0,5 s par clôture.
- Une prévente scannée puis chargée à la caisse.
- Une vente mise en attente puis rappelée sur un autre poste.
- Le rappel d'une prévente par son seul numéro du jour (« 5 »).
- La sortie d'une vente : la fenêtre « Mettre en attente et quitter / Abandonner / Rester ».

## 3. Nouveautés du paquet

**Fiche article**
- **Bouton « Historique »** sur une ligne de la liste des articles :
  - la fenêtre s'ouvre ;
  - la période Du / Au filtre la liste ;
  - « Imprimer » donne le PDF ;
  - « Excel » et « CSV » donnent les exports ;
  - Échap dans le champ de période ne ferme pas la fenêtre.
- **Article semblable**, à la création d'un article :
  - par la fiche : un nom ou un CIP proche d'un article actif affiche un bandeau, puis le bouton devient « Créer quand
    même ? », et le second clic crée l'article ;
  - par « Créer un produit » depuis une commande : même comportement.

**Bons et factures**
- **Bons par organisme** : la colonne « Facture » est en bleu et un clic ouvre la facture. Dans l'onglet Pointage, la
  colonne Ordonnance est masquée.
- **Récapitulatif par groupe** (Imprimer > « Récapitulatif par groupe ») : les totaux par groupe et le total général
  doivent être égaux à la liste.
- **Pointage des bons** :
  - un taux différent du contrat met la ligne en orange ;
  - un matricule déjà porté par une autre fiche client est signalé « doublon probable ».

**Commandes et BL**
- **Numéro de BL** :
  - il est lu à l'import et proposé dans « Créer BL » ;
  - un numéro déjà saisi pour le même grossiste est refusé ;
  - un numéro semblable fait apparaître « Créer quand même ? ».
- **Import de BL en masse** et **« Créer les BL importés »** : le droit `P_IMPORT_BL_MASSE` ne peut être accordé que
  par le super administrateur.
- **Fin de l'import en masse** : à la fin, un message s'affiche dans la fenêtre ; « OK » revient à la liste des
  commandes, et l'import ne peut pas être revalidé.
- **Entrée en stock de plusieurs BL** (« Gestion des entrées ») :
  - cocher deux BL, ou « tout sélectionner » ; le bouton affiche « ENTRER EN STOCK (n BL) » ;
  - un premier clic demande la confirmation dans le bouton, le second fait l'entrée ;
  - le stock de chaque produit augmente des quantités du BL, une seule fois ;
  - le droit `P_ENTREE_STOCK_BL_LOT` n'est accordé qu'au super administrateur.

**Suggestion**
- Choisir un produit, saisir une quantité, appuyer sur Entrée : la ligne est ajoutée. À l'écran, rien ne change.

## 4. Droits et réglages à revoir avec le pharmacien

- `P_RESERVE_LISTE`, les quatre droits des ventes en saisie, `P_IMPORT_BL_MASSE`, `P_ENTREE_STOCK_BL_LOT`, et les boutons de la fiche article
  (`P_BTN_IMPORT_ARTICLE`, `P_BTN_CREER_ARTICLE`, `P_BTN_MAJ_SEUIL`, `P_BTN_RECALCULER_SEUILS`).
- `VENTE_FIN_GARDE` : 06:10 par défaut ; le mettre à 00:00 si l'officine ne fait pas de garde de nuit.

## 5. À lire dans les journaux du 02/12

- **Lenteurs** : délais d'ajout et de clôture des ventes, recherche des produits, ouverture des écrans ABC, 20/80 et
  feuille de match.
- **Erreurs graves** :
  - interblocages de `marquer_mois_vente` (J30-12, corrigé par V7.6.51) ;
  - reprise du pool (J30-2) ;
  - `json is undefined` (J30-4) ;
  - NPE dans `getAccount` (J30-5) ;
  - fenêtre fermée avant la réponse (J30-8).
- **J30-7** : le pointage des bons en mode groupe ne doit plus apparaître. Son chemin a été retiré, et c'est le point
  « à vérifier au prochain journal ».
- **Ventes en saisie** : passages en « interrompue » et reprises, sans vente perdue ni reprise par une autre
  caissière.
- **Suppression d'une facture de groupe** : plus d'erreur GRAVE quand la vente a été modifiée après facturation.

## 6. Points de la session cloud, à vérifier sur SERVEURHP

1. V7.6.51 est-elle en service à la capitale ?
2. `max_connect_errors` et le `my.ini` corrigé.
3. Jeu de caractères par défaut de la base (`utf8mb3`) : c'est votre décision, car c'est une écriture en production.
4. Sauvegardes de nuit de 06:30 et 21:30 ; `log-bin` absent.
5. Tests de la recherche lente après une pause.

Les deux patches de la session cloud ne sont pas appliqués :
- `0001-releve-reseau-sans-port-3306.patch` est prêt ;
- `0002-journaux-capitale-30-11-historique.patch` est incomplet : il pointe vers trois fichiers qu'il n'ajoute pas.

**D'ici là, il ne faut pas relancer le relevé `TEST_RESEAU.md`** : il teste encore le port 3306 et peut bloquer les
postes.
