# Reconfirmation des points de Codex (ligne hors CA retirée de la balance)

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| Ligne retirée de l'écran, du PDF et des exports | Confirmé | Relu : BalanceSaleCash.js et EditionBalance.java ; jrxml sans la ligne | Rien à faire |
| Total espèces et ticket Z inchangés | Confirmé | Test sur capitale : total espèces 4 747 757 avant et après | Rien à faire |
| Test : contrôle écran lié à l'attribut data-vb | Confirmé (fragilité du test) | Exact | Test renforcé : texte visible du bloc, espaces normalisés |
| Test : contrôle PDF sensible aux espaces / sauts de ligne | Confirmé (fragilité du test) | Exact | Test renforcé : texte du PDF normalisé |
| En-tête du test décrivant l'ancien comportement | Confirmé | Exact | En-tête corrigé |
| Montants PDF comparés par indexOf (12 345 dans 112 345) | Confirmé, préexistant | Exact, hors de cette demande | Non corrigé (aucun échec constaté) |
| Jour d'essai sans espèces hors CA possible | Confirmé, préexistant | Le contrôle échoue alors (pas de faux succès) | Non corrigé |
| Écart TOTAL ESP du Z / balance (1 655 sur capitale) | — | Préexistant, même écart sur l'ancien code | À analyser à part |
