package rest.service.impl.details;

import javax.ejb.ApplicationException;

/**
 * Gestion des details, lot 5 : deconditionnement refuse avant toute ecriture (cause en clair pour l'ecran). La
 * transaction est annulee ; le message traverse l'EJB sans etre enveloppe.
 */
@ApplicationException(rollback = true)
public class DeconditionnementRefuse extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public DeconditionnementRefuse(String message) {
        super(message);
    }
}
