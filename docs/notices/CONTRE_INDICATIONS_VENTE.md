# Contre-indications à la vente (dossier du client × produits)

Demande du 05/12/2026. À l'écran de vente, quand un client est associé, croiser son DOSSIER (terrains et allergies
cochés dans la fiche : diabète, HTA, allergie à la pénicilline…) avec les produits saisis, et alerter (mode A) ou
bloquer (mode B) selon un paramètre.

## Analyse (courte)

Existant :
- Dossier du client : `t_client_terrain` (client × terrain) et la liste paramétrable `t_terrain_clinique` (code,
  libellé, catégorie terrain / allergie). Seuls des identifiants sont lus : aucune colonne nominative.
- Interactions entre produits de la vente : `VenteCtr.verifierInteractions`, bandeau `#bandeauInteractions`,
  `MonographieServiceImpl.interactionsVente`. Elles ne répondent que si `KEY_MONOGRAPHIE_ACTIF = 1` **et**
  `KEY_INTERACTIONS_VENTE = 1`. Sur le poste, les monographies sont coupées et le cache est vide.
- Rattachement produit → DCI : `t_famille_dci` est quasi vide (1 lien pour 11 678 articles actifs sur la copie de
  travail). Aucune classe thérapeutique dans `t_famille`. On ne peut donc pas s'appuyer seulement sur la DCI.
- La démonstration Posos reconnaît une substance par un mot du libellé (début de mot), avec des formes exclues
  (collyre, crème…). Elle porte 6 règles « terrain » (AINS × ulcère, insuffisance cardiaque, allergie AINS,
  anticoagulant, HTA ; corticoïde × diabète).

Choix :
- **Règles locales** `t_contre_indication_regle`, tenues par l'officine : terrain (ou allergie) × cible, gravité,
  message, conduite à tenir. La cible est au choix :
  - `MOT` : un ou plusieurs mots du libellé du produit, reconnus en début de mot (même règle que la démonstration
    Posos), avec des mots qui excluent (formes locales) ;
  - `DCI` : une DCI de `t_dci` (servira quand `t_famille_dci` sera rempli) ;
  - `ARTICLE` : un article précis.
- Gravité : 3 = contre-indication absolue, 2 = association déconseillée, 1 = précaution d'emploi.
- Liste de départ : les 6 règles terrain de la démonstration, plus allergie pénicilline et allergie sulfamides,
  marquées « à relire par un pharmacien » (`bool_A_RELIRE`), ce que l'écran de gestion affiche.
- Paramètre `KEY_CONTRE_INDICATION_MODE` : `A` (avertissement, par défaut) ou `B` (blocage).
- Mode A : bandeau non bloquant au-dessus des lignes, avec la gravité. Aucune trace.
- Mode B : une contre-indication absolue (gravité 3) non levée empêche la clôture, à l'écran **et** au serveur
  (`cloturer/vno`, `cloturer/assurance`). La levée se fait dans le bandeau, par confirmation dans le bouton
  (« Passer outre » puis « Vendre quand même ? »), réservée au droit `P_CONTRE_INDICATION_LEVER`, et tracée dans
  `t_contre_indication_levee` (vente, client, produit, règle, utilisateur, date ; une seule trace par levée).
- Vente sans client, ou client sans terrain : aucun contrôle, aucune requête de règles.
- Droits (recommandation en attente de réponse) : `P_CONTRE_INDICATION_LEVER` et `P_CONTRE_INDICATION_REGLES`
  (menu) donnés à l'installation aux profils Pharmacien, Pharmacien Assistant, Administrateur et Super Administrateur.
- `KEY_INTERACTIONS_VENTE` passe à 1 (décision du 05/12), avec mesure avant / après de l'ajout d'une ligne.
- Migration `V8.2.8__contre_indications_vente.sql` (numéro réservé dans les notes partagées).

## Lots

1. **Modèle** : migration (tables, paramètre, droits, menu, règles de départ, `KEY_INTERACTIONS_VENTE = 1`) et calcul
   pur `ContreIndications` (reconnaissance des cibles, alertes triées, dédoublonnage), avec son test de cohérence
   (milliers de combinaisons terrain × produit tirées avec une graine fixe).
2. **Service et API REST** `v1/contre-indications` : alertes d'une vente, levée, refus de clôture côté serveur ;
   gestion des règles (lister, enregistrer, activer / désactiver).
3. **Écran de vente** : bandeau `#bandeauContreIndications` rafraîchi à chaque ligne et à chaque changement de client ;
   mode B : clôture refusée tant qu'une contre-indication absolue n'est pas levée ; levée dans le bouton.
4. **Menu « Contre-indications »** (SERVICE CLIENT), déclaré dans `correctifs-affichage.js` : liste des règles,
   formulaire à droite (pas de fenêtre), activer / désactiver.
5. **Tests et mesures** : écran de vente par le vrai chemin (mode A et B, plusieurs terrains, sans client,
   interactions activées), rapprochement bandeau = règles = trace en base, bilan (une trace par levée, rien en mode A),
   ergonomie 1280 × 600, 1366 × 768, 1920 × 1080 ; mesure de l'ajout d'une ligne avant / après.

## Avancement

(rempli lot par lot)
