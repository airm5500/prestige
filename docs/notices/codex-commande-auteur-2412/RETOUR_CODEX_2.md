Seconde relecture du diff `HEAD~1 HEAD`, en lecture seule.

| Correction | Verdict |
|---|---|
| Confirmation des doublons | ✅ Correcte, sous réserve que les numéros soient uniques. |
| Transaction et verrouillage | ⚠️ Partiel. Les commandes sont verrouillées, mais pas explicitement leurs lignes ni les commandes jumelles. |
| Prise en compte de `recu` | ✅ Correcte. |
| Exclusion des lignes supprimées | ✅ Correcte pour l’empreinte. Les totaux affichés les incluent encore. |
| Retour en arrière | ⚠️ Partiel. Une modification de quantité ou de prix sans changement de statut ni d’auteur passe inaperçue. Les statuts des lignes peuvent être écrasés. |
| Collations MariaDB 10.x | ✅ Correction cohérente, compatibilité non exécutée. |
| Changement de prix par en-têtes | ✅ Correct. L’utilisateur est résolu avant la journalisation. |
| Isolation du test | ⚠️ Incomplète. Une commande concurrente répondant aux mêmes critères peut être supprimée. |
| Prix relu en base | ✅ Correct. |
| Restauration du paramètre | ✅ Correcte pour les valeurs attendues. |

**Conclusion :** trois réserves subsistent sur le verrouillage, le retour en arrière et l’isolation du test. Aucun autre défaut nouveau identifié à la lecture.

Aucun fichier modifié, aucun test exécuté.