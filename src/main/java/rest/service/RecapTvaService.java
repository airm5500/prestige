package rest.service;

import javax.ejb.Local;
import rest.service.tva.RecapTva;

/** Recap TVA d'une annee (plan du 24/12, point 8). */
@Local
public interface RecapTvaService {

    /** sansCoches : comme l'onglet TVA du meme menu ; false = menu « tout compris » (produits coches comptes). */
    RecapTva recap(int annee, String emplacementId, boolean sansCoches);
}
