# Troisième relecture du 22/12/2026

Branche `PRES-/message-reste-assurance-2212`, comparaison `74151083a..876a82123`. Aucun fichier modifié.

## 1. Confirmation partagée — Correct

`correctifs-affichage.js:2998-3060`

Les corrections répondent aux deux réserves précédentes.

- **3A.** Le double-clic ne donne plus le focus à la confirmation. La saisie de chiffres ou de lettres abandonne la confirmation lorsqu'elle possède le focus.
- **3B.** Un clic ailleurs pendant les 50 ms empêche effectivement la reprise du focus.

Aucune nouvelle régression identifiée à la lecture du composant partagé, référencé dans 176 fichiers applicatifs.

## 2. Entrée maintenue — Bloquant

`VenteCtr.js:11247-11282`

**Scénario**

1. L'utilisateur saisit un taux de 100 %.
2. Il maintient Entrée pour valider la cellule.
3. Après les 80 ms de temporisation, le gestionnaire clavier devient actif.
4. La répétition automatique d'Entrée confirme la prise en charge totale sans deuxième pression volontaire.

Le gestionnaire ne vérifie pas `ev.repeat`, contrairement à `PrestigeConfirmation`.

**Origine** — Préexistant.  
**Gravité** — Élevée, modification involontaire de la prise en charge.

**Correction recommandée** — Ignorer les événements Entrée répétés.

## 3. Question invisible toujours active — Bloquant

`VenteCtr.js:11385-11406`

La correction des réponses tardives couvre `enregistrerReferenceTp`, mais pas `confirmerPriseEnChargeTotale`.

**Scénario**

1. Confirmer le passage à 100 % sur la ligne A.
2. La réponse de `/premier` tarde.
3. Saisir 100 % sur la ligne B. Une nouvelle question apparaît.
4. Le refus de la ligne A remplace visuellement cette question.
5. Entrée confirme néanmoins la ligne B et déclenche son `PUT /premier`.

Le même risque existe avec une réponse positive ou une erreur HTTP tardive.

**Origine** — Préexistant, correction incomplète.  
**Gravité** — Élevée, confirmation d'une question devenue invisible.

**Correction recommandée** — Appliquer aux réponses de `/premier` les mêmes protections que celles ajoutées à `enregistrerReferenceTp`.

## 4. Autres corrections

| Point | Avis |
|---|---|
| Question initiale avec prix de référence inférieur | Correct |
| Refus tardif d'une saisie ordinaire | Correct |
| Erreur HTTP tardive d'une saisie ordinaire | Correct |
| Réaffichage du refus après rechargement | Cohérent à la lecture |
| Message de réussite après `/premier` | Imprécision préexistante |

À la ligne 11392, le message de réussite annonce encore « 100 % de cette ligne », même lorsque le prix de référence est inférieur au prix de vente. Gravité modérée.

## Vérifications effectuées

J'ai reproduit les points 2 et 3 par simulation JavaScript en mémoire, avec les fonctions extraites des deux versions du contrôleur. Les deux défauts existent dans les deux versions.

Les tests navigateur, Java et base de données n'ont pas été exécutés.

## Avis final

Les corrections apportées à `PrestigeConfirmation` sont satisfaisantes. Deux possibilités de confirmation involontaire subsistent dans le contrôleur de vente et justifient une correction avant validation.

**défavorable**