# Contre-vérification — Livré non facturé

**Avis défavorable à la fusion en l’état.** Plusieurs scénarios permettent une valorisation incorrecte du stock, une demande d’avoir injustifiée ou une perte de traçabilité.

J’ai comparé la branche `PRES-/livre-non-facture-2512`, commit `30668dc96`, à `52fca0b26`. Les 16 fichiers modifiés dans `src` ont été recensés.

La vérification est restée en lecture seule. Les calculs reproduits en mémoire sont distingués des défauts identifiés par lecture du code, conformément à `CLAUDE.md`.

## 1. Défauts introduits — gravité critique

### C1. Double revalorisation du stock lors de factures partielles

**Calcul reproduit.**

- `LivreNonFacture.java:81-86`
- `LivreNonFactureService.java:411-415,442-450`

Scénario :

- 10 boîtes non facturées à 100.
- 9 vendues avant facturation.
- Première facture de 5 boîtes à 120.
- Deuxième facture de 5 boîtes à 120.

| Étape | Prix moyen obtenu |
|---|---:|
| Initial | 100 |
| Première facture | 120 |
| Deuxième facture | 140 |

La seule boîte restante est revalorisée deux fois. Le résultat attendu est **120**.

Le calcul plafonne chaque correction au stock actuel, sans mémoriser les quantités déjà revalorisées.

### C2. Annulation d’une facture non réversible

**Calcul reproduit.**

- `LivreNonFacture.java:85-86`
- `LivreNonFactureService.java:488-501`
- `V9.0.8__livre_non_facture.sql:24-43`

Stock de 2 boîtes, prix moyen de 100. Une boîte est facturée à 101.

| Opération | Prix moyen |
|---|---:|
| Avant facture | 100 |
| Après facture | 101 |
| Après annulation | 101 |

L’arrondi de 100,5 donne 101 dans les deux sens. L’état initial n’est donc pas restauré.

La table des opérations ne conserve ni le prix moyen antérieur ni la valeur exacte de la correction. Une variation du stock entre facture et annulation aggrave cet écart.

### C3. Retour fournisseur classique avec avoir injustifié

**Suspecté par lecture du code.**

- `RetourFournisseurServiceImpl.java:321-341`
- `MvtProduitServiceImpl.java:1569-1578`
- `LivreNonFactureService.java:221-225`

Une boîte reçue à 1 000, entièrement non facturée, est retournée depuis le menu habituel « Retour fournisseur ».

Le retour classique reprend le PAF de 1 000 et calcule un montant de retour de 1 000. La protection contre les avoirs concerne uniquement les reprises déjà enregistrées dans `t_bl_non_facture_operation`.

Conséquences possibles :

- avoir demandé pour une boîte jamais facturée ;
- boîte toujours présente dans les éléments à régulariser ;
- facturation ultérieure d’une boîte déjà rendue.

### C4. Répétition d’une reprise partielle

**Suspecté par lecture du code.**

- `LivreNonFactureService.java:520-545,590-595,601-652`
- `LivreNonFacture.js:285-296,318-353`

Sur 10 boîtes à régulariser et 10 en stock, l’utilisateur demande une reprise de 3. Le serveur valide, mais la réponse réseau se perd.

Si la même demande est renvoyée, il reste 7 boîtes. La seconde reprise de 3 est donc recevable.

Résultat possible : **6 boîtes sorties au lieu de 3**.

Le verrou empêche deux traitements simultanés incompatibles, mais aucune clé d’idempotence ne distingue la répétition d’une demande déjà exécutée.

## 2. Défauts introduits — gravité élevée

| Réf. | Emplacement | Scénario et conséquence |
|---|---|---|
| E1 | `LivreNonFactureService.java:412-413,438-441` | Une ligne entièrement non facturée est régularisée en deux factures à un prix différent. Le PAF de la ligne d’origine reste inchangé, car sa correction exige une facturation intégrale en une fois. |
| E2 | `LivreNonFactureService.java:452-468,500` | Fiche initiale avec PAF 100 et PAT 95. Facturation à 120 puis annulation. Le code remet les deux prix à 100. Le PAT initial de 95 est perdu. |
| E3 | `LivreNonFactureService.java:459-468,500` | Un fournisseur avait déjà un PAF de 120 avant une facture faisant passer la fiche de 100 à 120. À l’annulation, sa ligne fournisseur peut être ramenée à 100 alors qu’elle n’avait pas été modifiée par la facture. |
| E4 | `LivreNonFactureService.java:534-536,584` ; `LivreNonFactureRessource.java:99-103` ; `RetourFournisseurRessource.java:183-189,555-559` | Un utilisateur disposant du nouveau menu peut provoquer directement une sortie de stock sans le privilège habituel `P_VALIDER_RETOUR_FRS`. |
| E5 | `LivreNonFactureService.java:614-626,388-395` | Sous `REPEATABLE READ`, la recherche ordinaire des cumuls et celle du numéro de facture peuvent lire un instantané antérieur à une transaction concurrente. Le verrou seul ne garantit pas la fraîcheur de ces lectures. |
| E6 | `LivreNonFactureService.java:186-191` ; `CommandeServiceImpl.java:416-433` | 10 boîtes commandées, 4 déclarées non facturées, seulement 6 reçues. Le programme considère automatiquement les 4 comme reçues et non facturées, sans identifier si les manquantes correspondaient justement à ces 4 boîtes. |
| E7 | `LivreNonFactureService.java:201-211,614-632` ; `RetourFournisseurServiceImpl.java:422-441` | Une annulation complète et une facturation peuvent passer leurs contrôles respectifs avant que l’autre opération soit enregistrée. Le BL et ses déclarations ne sont pas verrouillés suivant un protocole commun. |

Ces points restent à confirmer par des tests d’intégration.

## 3. Montants, statistiques et comptabilité

### E8. Les marges des ventes anciennes peuvent changer

**Défaut préexistant révélé par la nouvelle fonctionnalité.**

- `PilotageSql.java:77,128`
- `PilotageService.java:1260`
- `Dashboard.java:192-193`
- `LivreNonFactureService.java:452-455`

Une boîte achetée à 100 et vendue à 150 dégage initialement une marge de 50.

La facture arrive à 120. La fiche produit est corrigée. Les statistiques qui multiplient la quantité vendue par le PAF actuel peuvent désormais afficher une marge de 30 sur cette ancienne vente.

Les écritures de vente restent intactes, mais leur restitution historique change.

### E9. Les achats statistiques ne suivent pas nécessairement le mois de facturation

**Incompatibilité introduite avec un lecteur existant.**

- `PilotageSql.java:212-222`

Le calcul utilise `dt_UPDATED` du BL et `int_PAF × int_QTE_RECUE`.

Une livraison de décembre facturée en janvier est valorisée dans la période de réception. Le BL de régularisation de janvier ne possède aucune ligne et disparaît donc de cette requête.

Il faut distinguer cet indicateur d’achats des véritables statistiques d’entrée physique en stock, pour lesquelles la date de réception reste pertinente.

### E10. Ancienne modification de prix incompatible avec les exclusions

- `webservices/commandemanagement/bonlivraison/ws_transaction.jsp:95-99`
- `bonLivraisonManagement.java:1305,1375`
- `OrderServiceImpl.java:1028-1049`

L’API REST a été adaptée, mais l’ancien chemin JSP conserve un recalcul sur toute la quantité commandée.

Pour 10 boîtes dont 4 non facturées, une augmentation du prix de 100 à 110 doit ajouter 60 au HT. L’ancien calcul peut ajouter 100.

## 4. Défauts préexistants aggravés par la fonctionnalité

### P1. Suppression physique d’un BL

**Gravité critique.**

- `CommandeRessource.java:751-755`
- `OrderServiceImpl.java:2377-2393`
- `V9.0.8__livre_non_facture.sql:5-43`

La suppression retire les détails et le BL sans traiter les nouvelles déclarations ou opérations. Les nouvelles tables ne possèdent pas de clés étrangères garantissant leur intégrité.

Un BL ouvert comportant une déclaration peut donc laisser une déclaration orpheline. Le service ne contrôle pas non plus explicitement le statut du BL avant suppression.

### P2. Clôture par l’ancien chemin JSP

**Gravité élevée.**

- `webservices/commandemanagement/bonlivraison/ws_transaction.jsp:129-135`
- `bonLivraisonManagement.java:1903-1968`
- `CommandeServiceImpl.java:585-590`

La nouvelle initialisation de `quantite_entree` est effectuée dans `CommandeServiceImpl`.

L’ancienne clôture JSP ferme directement le BL. Une déclaration affectée par ce chemin peut conserver une quantité entrée nulle et ne jamais apparaître dans la liste à régulariser.

### P3. Retour complet susceptible de produire un stock négatif

**Gravité critique, préexistant.**

- `RetourFournisseurServiceImpl.java:419-445`
- `MvtProduitServiceImpl.java:2194-2202`

10 boîtes reçues, 8 vendues, 2 disponibles. Le retour complet soustrait directement les 10 boîtes reçues au stock de 2.

Résultat possible : **−8**.

Il valorise également le retour sur la totalité des quantités reçues, boîtes non facturées comprises.

## 5. Écran et ergonomie

| Gravité | Emplacement | Défaut suspecté |
|---|---|---|
| Élevée | `LivreNonFacture.js:25,89-91,225-226,273-288` | Sélection de lignes sur plusieurs pages sans conservation explicite des sélections et modifications hors page. Une facture regroupant les pages 1 et 2 peut perdre des lignes. |
| Élevée | `bonlivraison/action/add.js:483-523` | Plusieurs déclarations peuvent être envoyées avant réception des réponses. Une réponse ancienne peut réafficher un HT périmé. |
| Élevée | `bonlivraison/action/add.js:495-499,521-523` | En cas de réponse perdue après validation serveur, l’écran remet l’ancienne quantité et autorise ensuite la clôture sans relire le BL. |
| Moyenne | `LivreNonFacture.js:318-345` | Le verrou d’envoi est libéré avant la fin du rechargement des données. Une ancienne sélection peut redevenir utilisable pendant ce délai. |

## 6. Points contrôlés sans anomalie démontrée

- **Mouvement d’achat** — `TransactionServiceImpl.java:280-303` reprend bien les montants et la date du BL de régularisation.
- **Contrôle annuel** — `EtatControlBonServiceImpl.java:75-81` inclut explicitement les régularisations sans ligne.
- **Règlements fournisseurs** — `ReglementFournisseurServiceImpl.java:161,508-516,535-536` exploite les montants de l’en-tête.
- **Pointage des BL** — `PointageBLService.java:156-159` n’impose pas de détail produit pour les BL.
- **Reprise dédiée** — `LivreNonFactureService.java:529-545,571,584-588` contrôle le stock cumulé demandé et initialise un PAF nul.
- **Migration** — présence de `CREATE TABLE IF NOT EXISTS` et de contrôles `NOT EXISTS` pour les menus et privilèges. La compatibilité effective entre collations différentes reste à tester.
- **Requêtes SQL nouvelles** — aucune injection SQL démontrée dans les paramètres examinés.

## 7. Limites de la vérification

La contrainte de lecture seule a été respectée. Aucun fichier, aucune base, aucun déploiement et aucun paramètre Git permanent n’ont été modifiés.

Les deux anomalies arithmétiques C1 et C2 ont été reproduites en mémoire à partir des formules du code. Je n’ai pas exécuté les tests Java, les scénarios transactionnels sur base, les migrations ni les essais réels d’écran aux trois résolutions demandées. La couverture des lecteurs mobiles, des imports et des anciens chemins de gestion n’est pas exhaustive.

Les autres constats doivent donc conserver le statut **suspecté** jusqu’à reproduction, selon les règles du projet.

**Priorité de correction recommandée :** réversibilité de la valorisation, retours sans avoir, protection contre les doubles opérations, droits de sortie, puis cohérence des anciens chemins de clôture et de suppression.