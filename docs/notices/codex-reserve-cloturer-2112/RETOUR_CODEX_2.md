## Contre-vérification n°2 — `784945e7e`

**Avis : intégration encore déconseillée.** Plusieurs corrections sont justes, mais quatre risques élevés subsistent.

### Points à corriger

| Gravité | Constat | Référence |
|---|---|---|
| **Élevée** | `lignes_vues` contient aussi les lignes retirées. Si `reproposer` réactive une telle ligne pendant l'expiration du verrou, son identifiant reste connu. Elle peut donc être traitée sans avoir été confirmée comme traitable. | `traitementSuggestion.js:531-538, 901-918` · `SuggestionReserveServiceImpl.java:1192-1206, 2822-2858` |
| **Élevée** | `finaliserStatut` refuse correctement les états terminaux déjà lus, mais conserve un `em.find` sans verrou. Une clôture concurrente entre lecture et écriture peut encore être écrasée. Les lignes `ANNULEE` restent également comptées comme restantes. | `SuggestionReserveServiceImpl.java:1579-1610` |
| **Élevée** | Après reprise d'un produit par un BL, `reproposer` peut réactiver son ancienne ligne hors BL. La recherche des produits déjà proposés exclut les suggestions de BL. Risque de double proposition. | `SuggestionReserveServiceImpl.java:2808, 2833-2858, 2865-2878, 2915-2928` |
| **Élevée** | Nettoyage E2E encore insuffisamment isolé. Le test automatique sélectionne les lignes par produit et date, sans identifiant propre à l'exécution. Le test de clôture conserve une suppression large de `HMvtProduit`. | `test-suggestion-auto-systeme-2112.js:80-99` · `test-suggestion-cloturer-2112.js:74-87` |
| **Moyenne** | `supprimerLigne` accepte toujours une ligne `ANNULEE` lorsque son parent reste `EN_COURS`, et la transforme en `SUPPRIMEE`. | `SuggestionReserveServiceImpl.java:848-870` |
| **Moyenne** | Un JSON illisible ou un champ `lignes_vues` de mauvais type désactive silencieusement le contrôle, comme un ancien client. | `SuggestionReserveRessource.java:531-550` |

### Corrections validées par lecture

- **Verrou et états terminaux** — refus correctement placé dans `verifierVerrou`, sans régression directe identifiée chez ses appelants. `SuggestionReserveServiceImpl.java:725-750`.
- **Dernier retrait** — relecture verrouillée et restitution des quatre champs du verrou. `SuggestionReserveServiceImpl.java:1066-1098`.
- **Interface** — compteur recalculé, succès strict et pastille rafraîchie. `traitementSuggestion.js:273-275, 935-961`.
- **Historique et commentaires** — correction conforme. `SuggestionReserveServiceImpl.java:310, 630, 1501-1504`.
- **Compatibilité** — surcharge Java conservée, ancien client sans contenu accepté. `SuggestionReserveServiceImpl.java:1110-1123`.
- **Tests** — lecture `.xls`, motifs avec codes, reprise des droits, scénario `ECHEC` et cas 9 et 10 pertinents. `test-suggestion-cloturer-2112.js:245-291, 376-378` · `test-suggestion-auto-systeme-2112.js:193-200, 241-301, 306-310`.

Le compte rendu conserve les incohérences déjà signalées au §2.5, hors périmètre. Aucune régression directe supplémentaire identifiée sur `ecarterSensInverse`.

**Priorité avant intégration :** protéger la finalisation sous verrou, contrôler les lignes effectivement confirmées avec leurs quantités, préserver l'exclusivité des propositions BL et isoler le nettoyage E2E.

Vérification exclusivement statique. Aucun fichier modifié, aucun test lancé, aucune connexion à une base.
45 517
