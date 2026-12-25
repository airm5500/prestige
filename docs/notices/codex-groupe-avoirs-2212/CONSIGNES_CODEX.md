# Contre-vérification : écran des factures de groupe, avoirs FNE (22/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, ne lance ni build, ni test, ni déploiement, n'appelle pas la FNE. N'ouvre pas `D:\CONF\LABOREX\CONF`.

Changement à relire : `git diff 92a50e8c9 HEAD -- src`.

Défauts corrigés, tous deux anciens :
1. bouton « avoirs du groupe » jamais affiché : la liste ne fournissait pas `NB_CERTIFIEES`. Elle fournit maintenant `NB_CERTIFIEES` (réel) et `NB_CERTIFIEES_TEST` (test), par `CertificationsGroupe` ; l'écran choisit selon le mode ;
2. « Voir les différentes factures » levait une erreur JavaScript : `facturegroupe.js` créait une seconde fenêtre sans initialiser la sienne.
La confirmation des avoirs du groupe se fait maintenant dans le bouton.

Vérifie :
1. le compteur : mêmes règles que `FneServiceImpl.dejaCertifiee`, `createGroupeInvoice` et `createGroupeAvoir` ; cas partiel, avoir déjà émis, mode changé, page de 20 groupes avec beaucoup de factures (lenteur, limites) ; EclipseLink et non Hibernate ;
2. ce que l'apparition de ces boutons change pour l'officine, puisqu'ils n'étaient jamais visibles : droit d'émettre un avoir, double clic, avoir envoyé deux fois, message ;
3. `facturegroupe.js` : ouverture depuis `groupeInvoices.js` et `EditFactureManagerSo.js`, réouverture, fermeture, recherche, pagination, suppression d'une facture, détail et impression ;
4. les tests : assertion toujours vraie, cas annoncé mais non testé, donnée non remise en état.

N'invente pas de point : si une rubrique est sans défaut, dis-le. Une page au plus. Par point : fichier et ligne, introduit ou préexistant, gravité, scénario concret, test qui échouerait.
