package rest.service;

import javax.ejb.Local;
import rest.service.tva.RecapTva;

/** Recap TVA d'une annee (plan du 24/12, point 8). */
@Local
public interface RecapTvaService {

    RecapTva recap(int annee, String emplacementId);
}
