# Contre-verification du plan du 21/12 (lecture seule)

Branche `PRES-/plan-2112`, base 4ed97a21f. Lis `docs/notices/codex-plan-2112/diff.patch` puis le code voisin. Ne modifie rien.

Demande de l'utilisateur :
1. menu « ventedepot » : bouton d'impression par ligne ; PDF avec un champ a cocher et un champ « quantite retenue » ;
2. pareil pour les ventes en attente ;
3. liste des bons par organisme : pagination du PDF ;
4. BL CSV Tedis : le modele a-t-il change ? (8 colonnes avant ; 10 maintenant : designation et un indicateur 0/1) ;
5. annulation a la date de la vente : imprimer automatiquement le ticket d'annulation ;
6. utilisateurs desactives : les retirer de RH > Employes et de la messagerie interne ;
7. icone du second mode mobile : elle doit remplir le cadre.

Cherche en priorite :
- toute REGRESSION (vente, impression, import de BL, messagerie, RH, borne de pointage, PDF des bons) ;
- droits et fuite d'information de la route `ventestats/preventes/{id}/controle` ;
- `PageSurTotal` : dernier numero juste, superposition avec le contenu ;
- SQL de `MessageInterneService` (GROUP BY / HAVING, collations, membres sans utilisateur, pastille des non lus coherente) ;
- rang des colonnes de `DepotListCtr`, evenements de clic des colonnes d'actions de `Pending.js` ;
- CSS de l'icone : etats survol, desactive, retrait du second mode, autres boutons touches ;
- faiblesses des tests (faux succes, nettoyage incomplet).

Rends une liste : gravite, fichier:ligne, scenario concret, introduit ou preexistant, confirme ou suspecte. En francais.
