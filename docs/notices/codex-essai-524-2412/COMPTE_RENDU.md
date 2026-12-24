# Essai mobile 5.24.0 : compte rendu de la contre-vérification (24/12/2026)

Simulation par HTTP sur domain8 (base providence) : 12/12, dont trois jeux du défaut d'avant. Après elle, seuls des textes
ont changé. Pas encore essayé avec de vrais terminaux.

| Point de Codex | Reconfirmation | Suite |
|---|---|---|
| Perte brève invisible | confirmé | corrigé par `depuis` ; simulation « quelques millisecondes » |
| Perte dans la même seconde que l'ouverture | vrai, mais l'application ne redemande que toutes les 20 s | limite écrite dans la fiche |
| Seuil de 120 s, compteur trop large, contrôle des restes, pose incomplète, retrait par préfixe | confirmés | corrigés |
| Comptes laissés actifs si un lot est saisi | confirmé | comptes désactivés en premier |
| Libération à 119 s prise pour une expiration | vrai, signal toutes les 20 s : n'arrive pas dans l'essai | écarté |
| Retrait sans preuve d'origine | identifiants `ZZE524-…` propres à cet outil ; la pose refuse une collision | écarté |
| Dossier du dépôt nommé `..essai`, fichiers d'un autre dans le dossier d'essai | cas artificiels, dossier dédié | écartés |
| Attendus des étapes 2, 3 et 5 trop affirmatifs | confirmé | reformulés |

Avis de Codex au second passage : défavorable pour valider seul la mise en officine, utile pour un essai exploratoire.
Les textes repris ensuite n'ont pas été relus par Codex.
