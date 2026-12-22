# Sixième relecture (22/12/2026), lecture seule

Arbre `D:\projet\p3\reste-2212`, branche `PRES-/message-reste-assurance-2212`. Lire `RETOUR_CODEX_5.md`, puis
`git diff f50d65b2e HEAD`.

Réponse au point 3, prouvée par un test navigateur à la molette (rouge avant, 40 sur 40 après) : Entrée ramène la
question à l'écran sans confirmer (`montrerMessageReferenceTp` rend vrai si la page a défilé) ; l'Entrée suivante
confirme. Point 4 : le test exige la réception de `/parts`.

Vérifier : la correction, qu'elle ne peut pas empêcher une confirmation légitime, et l'ensemble de la branche par
rapport à `origin/integration/recette-2026-10-29` pour une régression introduite. Séparer « bloquant » (introduit ici,
ou risque réel pour l'officine) et « amélioration ». Finir par « favorable » ou « défavorable ».
