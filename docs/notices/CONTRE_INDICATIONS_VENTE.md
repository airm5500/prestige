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

Tous les lots sont faits (branche `PRES-/contre-indications-vente-bcace6`, essais sur domain8, base `laborex_v1_db`).

| Lot | Contenu | Tests |
|-----|---------|-------|
| 1 | Migration V8.2.8 (règles, traces de levée, paramètre `KEY_CONTRE_INDICATION_MODE` = A, droits, menu, 8 règles de départ « à relire », `KEY_INTERACTIONS_VENTE` = 1) ; calcul pur `ContreIndications` | `ContreIndicationsCoherenceTest` (20 000 cas, graine 20261205, contre un calcul indépendant) ; `ReglesDeDepartTest` (libellés réels du rayon ; « GEL » = gélule n'exclut rien) |
| 2 | `ContreIndicationService`, API `v1/contre-indications` ; refus serveur de `cloturer/vno` et `cloturer/assurance` (v1 et v2) en mode B | `ContreIndicationServiceTest` (saisie d'une règle) |
| 3 | Bandeau du dossier client à l'écran de vente ; mode B : « TERMINER » refusé tant qu'une contre-indication absolue n'est pas levée ; levée dans le bouton (« Passer outre » puis « Vendre quand même ? ») | e2e ci-dessous |
| 4 | Menu « Contre-indications » (SERVICE CLIENT), déclaré dans `correctifs-affichage.js` : liste, formulaire à droite, aperçu des produits visés, enregistrer / désactiver confirmés dans le bouton | e2e ci-dessous |
| 5 | Test d'écran complet, mesure de l'ajout d'une ligne | `plan0512/test-contre-indications-vente-0512.js` : 50/50 ; sur l'ancien code (`dbff97836`) : échec (« bandeau des contre-indications présent ») |

### Test d'écran (`plan0512/test-contre-indications-vente-0512.js`)

- Rapprochement : règles en base = réponse du serveur = bandeau, ligne par ligne (produit, terrain, niveau, ordre) ;
  aperçu du menu = base ; trace de levée = vente, client, produit, règle, utilisateur.
- Bilan : mode A et vente sans client → aucune trace ; mode B → exactement une trace par levée, levée rejouée sans
  seconde trace, levée d'une alerte inexistante refusée sans trace, aucune trace sur les autres ventes.
- Cas : mode A sans client / avec client associé après les lignes ; mode B avec client associé avant les lignes ;
  mode B sans client ; quatre terrains (ulcère, HTA, allergie pénicilline, diabète) ; quantité 2 ; gravités 1 et 3
  (la précaution n'a pas de bouton) ; double-clic sur « Passer outre » sans effet ; refus à l'écran (aucune requête) et
  refus du serveur ; règle créée par le menu lue à la vente, puis désactivée et plus lue ; interactions activées.
- Ergonomie : 1280 × 600, 1366 × 768, 1920 × 1080 : bandeau visible, « Passer outre » et « TERMINER LA VENTE »
  visibles et non recouverts, dernière ligne atteinte ; menu : « Enregistrer » et « Produits visés » non recouverts.

### Mesure de l'ajout d'une ligne (`plan0512/mesure-ajout-ligne-contre-indications-0512.js`)

Client à 4 terrains, 12 lignes ajoutées au clavier (la première, qui crée la vente, n'est pas comptée), domain8.

| Code | Ligne dans la grille (médiane / max) | Jusqu'à la fin des bandeaux (médiane / max) |
|------|--------------------------------------|---------------------------------------------|
| Avant (`dbff97836`, interactions à 0), 2 passages | 163 / 261 ms ; 136 / 149 ms | 195 / 301 ms ; 170 / 192 ms |
| Après (interactions à 1, contre-indications), 3 passages | 184 / 242 ms ; 184 / 206 ms ; 160 / 179 ms | 237 / 2065 ms ; 225 / 247 ms ; 204 / 217 ms |

Les bandeaux sont chargés après l'ajout, sans bloquer la saisie : environ +30 à +40 ms de médiane jusqu'à la fin des
bandeaux, rien de perceptible. Un pic isolé à 2 s au premier passage après redémarrage ne s'est pas reproduit.
Les monographies sont coupées sur le poste (`KEY_MONOGRAPHIE_ACTIF` = 0) : avec Pharmagora activé et injoignable, le
bandeau des interactions attendrait le serveur distant (appel asynchrone, saisie non bloquée) ; à mesurer en recette.

### Restes, hors de ce travail

- Levée par un pharmacien depuis la session d'un caissier (aujourd'hui : il faut la session d'un utilisateur ayant
  `P_CONTRE_INDICATION_LEVER`).
- Vente en dépôt : pas de bandeau.
- `t_famille_dci` presque vide : elle sera renseignée (décision du 05/12) ; d'ici là, les règles visent surtout des
  mots du nom, et le ciblage par DCI, déjà prévu, s'appliquera dès qu'elle le sera.
- Droit de levée et de gestion des règles : Pharmacien, Pharmacien Assistant, Administrateur, Super Administrateur,
  confirmé le 05/12.
- Interactions entre produits : la source sera Mayite, par l'extranet du grossiste (décision du 05/12), pas
  Pharmagora ; le délai du bandeau des interactions sera à mesurer quand elle sera branchée.
