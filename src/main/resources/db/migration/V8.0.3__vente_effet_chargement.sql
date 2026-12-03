-- Demande du 02/12/2026 : ecran de vente sans « effet de chargement » a l'ajout d'un produit et a la cloture.
-- Parametre VENTE_EFFET_CHARGEMENT, relu a chaque ouverture de l'ecran de vente (aucun redeploiement) :
--   actuel : boite « En cours de traitement » puis rechargement de la grille (voile « En cours de chargement »),
--            exactement comme avant ;
--   simple : memes appels, sans boite ni voile ; le bouton ou le champ montre l'attente et la saisie est verrouillee ;
--   mieux  : un seul aller-retour, la reponse de l'ajout porte les lignes de la page affichee ; a la cloture la
--            grille est videe sur place, sans rechargement.
-- Valeur absente ou inconnue : mieux. Rejouable (insertion conditionnelle).
INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED)
SELECT 'VENTE_EFFET_CHARGEMENT', 'mieux',
       'Ecran de vente, ajout d''un produit et cloture : actuel (boite et voile de chargement), simple (sans boite ni voile, memes appels), mieux (un seul aller-retour, grille mise a jour sur place)',
       'CUSTOMER', 'enable', NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'VENTE_EFFET_CHARGEMENT');

INSERT INTO parametre_explication (str_KEY, explication)
SELECT 'VENTE_EFFET_CHARGEMENT',
       '{"regle":"Règle l''affichage de l''écran de vente pendant l''ajout d''un produit et la clôture. La valeur est relue à chaque ouverture de l''écran de vente.","titre":"Effet de chargement de l''écran de vente","entetes":["Valeur","Effet"],"cas":[["actuel","Fenêtre « En cours de traitement », puis la grille se recharge avec le voile « En cours de chargement »."],["simple","Mêmes échanges avec le serveur, sans fenêtre ni voile : le bouton ou le champ indique l''attente et la saisie est bloquée jusqu''à la réponse."],["mieux","Un seul échange : la réponse de l''ajout apporte les lignes à jour, la grille change sur place ; à la clôture, la grille est vidée sans rechargement. Valeur par défaut."]],"rappels":["Une valeur vide ou inconnue vaut « mieux »."]}'
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM parametre_explication WHERE str_KEY = 'VENTE_EFFET_CHARGEMENT');
