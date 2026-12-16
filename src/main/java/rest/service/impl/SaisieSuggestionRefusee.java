package rest.service.impl;

import javax.ejb.ApplicationException;

/**
 * Suggestion de commande, 16/12 : saisie refusee avant toute ecriture (quantite, prix, seuil ou montant hors bornes).
 * La transaction est annulee ; le message traverse l'EJB sans etre enveloppe et l'ecran le montre dans le champ.
 */
@ApplicationException(rollback = true)
public class SaisieSuggestionRefusee extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public SaisieSuggestionRefusee(String message) {
        super(message);
    }
}
