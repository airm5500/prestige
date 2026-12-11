# Contre-vérification Codex n° 2 : suggestion écrite une transaction par produit (10/12/2026)

Mêmes règles que `CONSIGNES_CODEX.md` : ne modifie aucun fichier ; n'ouvre ni `D:\CONF\LABOREX\CONF` ni aucun
`domain.xml` ; ne lis aucune colonne nominative ; réponds en français. **Relecture seule : ne lance aucun test** (le
poste sert à des mesures ; les tests sont rejoués à part).

Diff à relire : `git diff 27c9a4b9e HEAD` sur la branche `PRES-/interblocages-verrouiller-articles-984bba`.

## Pourquoi

L'essai de charge à 15 postes, rejoué avec V8.4.8 (FORCE INDEX, déclencheurs d'insertion incrémentaux, en-tête en
`LOCK IN SHARE MODE`), a donné 12 interblocages en 7 minutes, contre 91 en 19 minutes avant. Onze suivaient le même
cycle à trois transactions :
- T3, la suggestion par quantités vendues : une transaction de 15 à 20 s. Le déclencheur d'insertion passe chaque fiche
  suggérée à 1/1 et la garde en verrou exclusif jusqu'à la fin.
- T2, une caisse : elle tient le compteur `reference` (`SELECT … FOR UPDATE`), puis insère `t_preenregistrement_detail`.
  La clé étrangère attend une fiche tenue par T3.
- T1, une autre caisse : elle tient sa fiche (`verrouillerArticles`) et attend le compteur.
- T3 attend la fiche de T1.

## Ce qui change

- Nouvel EJB `rest/service/impl/EcritureSuggestionLots.java`. Trois méthodes en `REQUIRES_NEW` :
  - `creerEntete` : en-tête validé tout de suite ;
  - `ecrireLignesProduit` : les lignes d'un seul produit, validées ou annulées ensemble ;
  - `retirerEntetes` : en-têtes restés vides.
- `SuggestionImpl.creerLignesArticlesVendus` :
  - les en-têtes passent par `creerEntete` ;
  - les lignes, triées (`ordreEcriture`) puis regroupées par produit (`parProduit`), passent un produit par
    transaction ;
  - un produit en erreur est signalé « Erreur technique », comme une ligne en erreur avant ;
  - les en-têtes vides sont retirés.
- Méthodes d'écriture rendues statiques sur un `EntityManager` donné (`nouvelleEntete`, `creerFamilleGrossiste`,
  `findOrCreateFamilleGrossiste`, `initTSuggestionOrderDetail`). Les méthodes d'instance d'avant y délèguent, et leur
  comportement est censé rester identique pour les autres appelants.
- `LigneAEcrire.suggestion` devient l'identifiant de l'en-tête. Nouvelles méthodes `parProduit` et
  `ligneParIdentifiants`.
- Tests :
  - `interblocage-indicateur.sh`, scénario 6 (le cycle à trois rejoué) ;
  - `OrdreEcritureSuggestionTest` (groupes d'un seul produit, ordre, identifiants et couples actifs) ;
  - `test-suggestion-quantites-vendues-1012.js`, cas « panne au milieu » (déclencheur d'essai qui refuse un produit).

## Ce qui est demandé

Pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et scénario précis qui le prouverait.

1. **Garantie** : la suggestion peut-elle encore tenir deux fiches à la fois ? Regarder :
   - les couples produit-grossiste créés ;
   - le contexte de persistance de la transaction appelante : entités chargées, éventuelles écritures au commit,
     `FlushModeType.COMMIT` ;
   - l'en-tête et le grossiste verrouillés en partagé ;
   - d'autres verrous pris par la transaction appelante, qui reste ouverte pendant toute l'écriture.
2. **Équivalence** : mêmes lignes, prix, couples, compteurs, ignorés et messages qu'avant ? Cas à couvrir :
   - plusieurs couples actifs ;
   - lecture groupée en échec (`couples == null`) ;
   - produit chez plusieurs grossistes ;
   - grossiste introuvable ;
   - quantité 0 ;
   - produit déconditionné.
   Les autres appelants des méthodes rendues statiques (vente, fusion, éclatement, reliquat, suggestion manuelle)
   gardent-ils exactement le même comportement ?
3. **Panne** : en cas d'arrêt au milieu (exception, délai de transaction, arrêt du serveur), que reste-t-il en base ?
   - lignes orphelines ;
   - en-têtes vides restés : par exemple si `retirerEntetes` échoue, ou si le serveur s'arrête avant ;
   - couples créés sans ligne ;
   - état des fiches.
   Ce reste est-il visible et réparable depuis l'écran des suggestions ?
4. **Transactions EJB** : les appels passent-ils bien par le mandataire du conteneur (`@EJB`), donc avec une vraie
   `REQUIRES_NEW` ? Que se passe-t-il quand une méthode en `REQUIRES_NEW` lève une exception ? Exception système ou
   applicative, annulation de la transaction, instance détruite : la transaction appelante est-elle marquée pour
   annulation ? Quel effet sur le pool de connexions (une connexion de plus par appel) et sur le délai de transaction
   de l'appelant ?
5. **Durée** : 2 900 transactions au lieu d'une. Estimer le surcoût (commit, `find` par produit, cache de second
   niveau d'EclipseLink).
6. **Tests** : prouvent-ils chaque règle ? Le cas « panne » échoue-t-il vraiment sur l'ancien code ? Son déclencheur
   d'essai est-il toujours retiré, même en cas d'arrêt ?
7. Toute autre erreur.

Rends le retour : liste numérotée, chaque point classé confirmé / suspecté / remarque.
