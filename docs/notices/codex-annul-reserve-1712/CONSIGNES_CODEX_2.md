# Seconde contre-verification Codex : point 10 (annulation de reserve en double)

Lecture seule, en francais. Ne rien modifier, rien ecrire en base.

Premiere relecture : docs/notices/codex-annul-reserve-1712/codex.log. Points retenus et traites dans le commit courant
(comparer a 98617e363 et a 6eb06b6bc) :
- plus de verrou de ligne (ordre stock -> ligne du traitement et du retrait garde) : apres un echec de
  annulerLigneIsolee, refusApresEchec relit l'etat de la ligne par requete directe ; ANNULEE -> LIGNE_DEJA_ANNULEE ;
- lignes deja annulees vues a la preparation comptees (deja_annulees) : second clic apres coup = « deja annulee » ;
- rien n'a ete defait par l'appel -> aucune ecriture (finaliserAnnulation non appele ; annulerLigne ne recalcule pas) ;
- lignes deja annulees presentees comme celles de la preparation (identite + motif, sans code) ;
- test R4 complete (code, aucun refus, statut final) ; nouveau cas R4b (second clic apres coup, bilan : rien ne bouge).
Resultats : ancien code 31/38 (R4 et R4b en echec), correction 38/38.
Non corriges (non prouves ou hors point 10, a signaler) : TRAITEE -> EN_COURS si tout est refuse, annulation directe
concurrente, restauration des produits du test.

A verifier : regression introduite (annulation normale, partielle, refus de stock, annulerLigne, ecran
SuggestionsGrid.js et action/traitementSuggestion.js), cas ou refusApresEchec masquerait un vrai echec technique,
lecture directe hors transaction (annulerSuggestion est NOT_SUPPORTED ; annulerLigne est en transaction), tests.
Pour chaque point : fichier, ligne, gravite, scenario, introduit ou preexistant.
