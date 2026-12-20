# Contre-vérification : titres « tout compris » des éditions annexes (20/12)

Lecture seule : ne modifie aucun fichier. Branche PRES-/menus-hors-ca-1812-15af7b ; diff à relire :
`git diff 780271cf1..ab36fad01 -- src/` (le reste du commit est de la documentation et des journaux de tests).

## Demande

Réponse de l'utilisateur du 19/12, « Oui, ajouter » : sur la copie « Balance Vente/Caisse2 tout compris », les
éditions annexes disent « (TOUT COMPRIS) » dans leur titre ; sur l'écran d'origine, les titres restent ceux d'avant.
Même chose pour la fenêtre « Évolution du CA » ouverte depuis « Tableau bord pharmacien tout compris ».

Éditions touchées :
- panier moyen PDF et Excel (`BalanceVenteRessource`) ;
- analyse comparative PDF (paramètre `P_PERIODE` du jrxml, qui sert aussi au PDF de l'évolution par mode) et Excel ;
- évolution par mode Excel ;
- ancienne balance PDF (`Balance.generatepdf`, appelée par `BalancePdfServlet` en mode BALANCE et BALANCE_CARNET) ;
- `EvolutionCa.js`.

## À faire

1. **Relire le diff.**
   - Le suffixe n'apparaît-il que lorsque `sansCoches` vaut false ?
   - Un appel sans le paramètre garde-t-il exactement le titre d'avant ? Le paramètre vaut true par défaut
     (`@DefaultValue("true")`, `Params.isSansCoches()`).
   - Vérifier BALANCE_CARNET et le carnet en particulier, où le paramètre n'est pas posé.
2. **Chercher tout lecteur qui compare ces titres à l'identique**, et qui casserait : tests, exports, `jrxml`,
   `ClasseurExcel`, nom de fichier tiré du titre.
3. **Relire le test `src/test/e2e/balance/test-editions-annexes-tout-compris-1912.js`.**
   - Est-il assez strict ? Peut-il passer à tort ?
   - Le relevé de l'adresse (première demande d'édition émise après le clic) est-il sûr ?
   - L'accord du titre avec le paramètre est-il vérifié dans les deux sens ?
4. **Si ton environnement le permet, rejouer le test**, sur le domaine 11 et la base capitale :
   `DB_TEST=capitale E2E_BASE_LIBRE=1 BASE=http://localhost:18090/prestige
   PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain11 NODE_PATH=D:\outils-e2e\node_modules
   PLAYWRIGHT_BROWSERS_PATH=D:\pw-browsers`, sous `/d/projet/p3/avec-verrou.sh domain11 "codex annexes" node …`.
   - Résultats attendus : 50/50 (`docs/notices/codex-menus-tout-compris-1912/test-annexes-50.log`).
   - Le test des paires (`test-menus-tout-compris-rapprochement-1812.js`) donne 120/120, dont 14 PDF de servlet non
     vérifiables sur ce domaine.
   - Si tu ne peux pas rejouer, dis-le.
5. **Ergonomie.** Le titre plus long de la fenêtre « Évolution du CA tout compris » tient-il à 1280 × 600 ?

## Forme de la réponse

Pour chaque point trouvé :
- le fichier et la ligne ;
- défaut introduit ou préexistant ;
- la gravité ;
- « confirmé » s'il est prouvé par un test ou rejoué, « suspecté » sinon ;
- la preuve.

Pas de reformulation de ce qui est juste : une ligne « rien à signaler » par point vérifié suffit.
