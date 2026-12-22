# Deuxième relecture (22/12/2026), lecture seule

Arbre `D:\projet\p3\reste-2212`, branche `PRES-/message-reste-assurance-2212`. Lire `RETOUR_CODEX.md`, puis
`git diff 04ae57edf HEAD`.

Réponses à la première relecture :
- 100 % « de son prix de référence » quand l'assurance ne couvre pas toute la ligne ; montant d'avant de l'assurance
  choisie ; plafond signalé pour chacune : corrigés.
- réponse lente d'une saisie pendant une question : prouvée par un test, corrigée ; vente changée : vérifiée.
- `/parts` refuse si KEY_PRISE_EN_CHARGE_TOTALE vaut 0 ; exception de la lecture sans effet sur la saisie.
- écart de moins de 1 F après arrondi : écarté (aucun franc à annoncer). Vente clôturée : écarté (lecture seule).

Ajouts à examiner :
1. `appliquerNetReferenceTp` met à jour « DONT COMPTANT » et « DONT PART CLIENT » ;
2. `montrerMessageReferenceTp` (défilement si le message est hors de vue) ;
3. `PrestigeConfirmation.icone` (partagé par ~150 écrans) : origine clavier lue sur le clic, focus repris après 50 ms ;
   la douchette après un clic SOURIS ne doit jamais pouvoir confirmer.

Dire pour chacun : correct ou non, scénario exact, introduit ou préexistant. Finir par « favorable » ou « défavorable ».
