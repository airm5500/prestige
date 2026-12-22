package rest.service;

import commonTasks.dto.MontantAPaye;
import commonTasks.dto.SalesParams;
import commonTasks.dto.TiersPayantParams;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClientTiersPayent;
import java.util.List;
import java.util.Map;
import javax.ejb.Local;
import rest.service.calculation.dto.PartLigneTp;

/**
 *
 * @author koben
 */
@Local
public interface SalesNetComputingService {

    MontantAPaye computeVONet(SalesParams params);

    /**
     * Demande du 22/12/2026 : parts de chaque tiers-payant sur une ligne, demandee et obtenue, par le moteur du net et
     * sans rien ecrire.
     *
     * @param premierTiersPayantId
     *            tiers-payant suppose passer en premier sur la ligne (question des 100 %), ou null : la ligne telle
     *            quelle
     *
     * @return liste vide si la ligne n'est pas calculee par le moteur (autre type de vente, ligne au comptant) ou en
     *         cas d'erreur : la caisse n'affiche alors pas le detail
     */
    List<PartLigneTp> partsDeLaLigne(SalesParams params, String detailId, String premierTiersPayantId);

    MontantAPaye calculeRepair(TPreenregistrement op,
            List<TPreenregistrementCompteClientTiersPayent> compteClientTiersPayents,
            Map<String, List<TiersPayantParams>> tpsBons);// juste pour une maintenance du 01/11/2025
}
