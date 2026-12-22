# Quatrième relecture (22/12/2026), lecture seule

Arbre `D:\projet\p3\reste-2212`, branche `PRES-/message-reste-assurance-2212`. Lire `RETOUR_CODEX_3.md`, puis
`git diff 876a82123 HEAD`.

Réponses à la troisième relecture, chacune prouvée par un test qui échouait (3 contrôles rouges, puis 38 sur 38) :
- point 2 : Entrée répétée (`ev.repeat`) ignorée, la question reste ;
- point 3 : refus ou erreur tardifs de `/premier` : question suivante retirée ; réussite tardive : elle reste affichée ;
- règle générale : Entrée ne confirme que si la question est affichée (`questionReferenceTpAffichee`) ;
- message de réussite exact quand le prix de référence est plus bas.

Vérifier aussi : `annoncerParts` qui répond après le retrait de la question, les écouteurs clavier et souris bien
retirés dans tous les cas, et l'absence de régression pour une double assurance sans prix de référence. Pour chaque
point : scénario exact, introduit ou préexistant, gravité. Finir par « favorable » ou « défavorable ».
