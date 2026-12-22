# Troisième relecture (22/12/2026), lecture seule

Arbre `D:\projet\p3\reste-2212`, branche `PRES-/message-reste-assurance-2212`. Lire `RETOUR_CODEX_2.md`, puis
`git diff 74151083a HEAD`.

Réponses à la deuxième relecture, chacune prouvée par un test qui échouait :
- 3A : la souris ne donne plus le focus à la confirmation (`mousedown` + `preventDefault`) ; tout caractère imprimable
  abandonne la confirmation, à la souris comme au clavier (test : double-clic puis douchette, 3 écrans) ;
- 3B : un clic ailleurs dans les 50 ms annule la reprise du focus ;
- 4 : question initiale exacte sans les montants ; refus ou erreur tardifs : la question est retirée, Entrée ne la
  confirme plus ;
- 2 : « message au-dessus de la zone » non reproduit, non retenu. Le test a montré un autre cas, corrigé : après un
  refus, le rechargement de la liste remontait la page et cachait le message (`remontrerMessageReferenceTp`).

Chercher surtout : une façon de confirmer sans le vouloir, une régression pour les ~150 écrans qui utilisent
`PrestigeConfirmation`, une question laissée active mais invisible. Pour chaque point : scénario exact, introduit ou
préexistant, gravité. Finir par « favorable » ou « défavorable ».
