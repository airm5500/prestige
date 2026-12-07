Relecture en lecture seule du dernier commit de la branche PRES-/gestion-details (PAT = PAF sur les entrees directes). Ne modifie aucun fichier. Reponds en francais.

1. familleManagement.createProductDecondition (appele par ws_transaction.jsp?mode=decondition) passe desormais int_PAF a la place de int_PAT.
   - La correction est-elle juste ?
   - Un autre appelant de createProductDecondition, ou de familleManagement.create avec un parent, qui creerait un detail avec PAT ≠ PAF ?
   - Une regression possible ?
2. ProduitServiceImpl.create (route v1/produit/create) : une fiche detail (bool_DECONDITIONNE = 1) prend PAT = PAF.
   - La correction est-elle juste ?
   - Elle n'a pas pu etre eprouvee de bout en bout : la route echoue pour tout article (identifiant UUID de 36 caracteres, t_famille_history.lg_FAMILLE_ID en a 30, le declencheur d'insertion de t_famille y ecrit). Confirme ou infirme ce diagnostic.
3. Reste-t-il une autre voie, ecran, REST ou JSP, qui cree un detail avec PAT ≠ PAF ?
4. Le test test-pat-entrees-directes-0712.js dit-il ce qu'il pretend ? Un faux code qui passerait ? Le nettoyage est-il complet ?

Pour chaque point : constat, gravite, fichier et ligne, test qui le montrerait.
