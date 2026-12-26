package rest.service.impl;

import commonTasks.dto.TvaDTO;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import rest.service.BalanceService;
import rest.service.RecapTvaService;
import rest.service.dto.BalanceParamsDTO;
import rest.service.tva.RecapTva;

/**
 * Chaque mois est lu par le calcul de l'onglet TVA (memes filtres et memes parametres) : le mois du recap est donc egal
 * a l'onglet sur la meme periode. La TVA deductible est celle des bons de livraison entres en stock, au mois de leur
 * date de livraison ; les retours fournisseurs n'en sont pas deduits.
 */
@Stateless
public class RecapTvaServiceImpl implements RecapTvaService {

    private static final String DEDUCTIBLE_SQL = "SELECT MONTH(b.dt_DATE_LIVRAISON), SUM(COALESCE(b.int_TVA,0))"
            + " FROM t_bon_livraison b JOIN t_user u ON u.lg_USER_ID=b.lg_USER_ID"
            + " WHERE b.str_STATUT='is_Closed' AND b.dt_DATE_LIVRAISON >= ?1 AND b.dt_DATE_LIVRAISON < ?2"
            + " AND u.lg_EMPLACEMENT_ID=?3 GROUP BY MONTH(b.dt_DATE_LIVRAISON)";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private BalanceService balanceService;

    @Override
    public RecapTva recap(int annee, String emplacementId) {
        return recap(annee, emplacementId, LocalDate.now());
    }

    RecapTva recap(int annee, String emplacementId, LocalDate aujourdhui) {
        List<List<TvaDTO>> ventes = new ArrayList<>();
        for (int m = 1; m <= 12; m++) {
            LocalDate debut = LocalDate.of(annee, m, 1);
            if (debut.isAfter(aujourdhui)) {
                ventes.add(List.of());
                continue;
            }
            LocalDate fin = debut.withDayOfMonth(debut.lengthOfMonth());
            ventes.add(balanceService.statistiqueTva(BalanceParamsDTO.builder().dtStart(debut.toString())
                    .dtEnd(fin.toString()).emplacementId(emplacementId).build()));
        }
        return new RecapTva(annee, ventes, deductibles(annee, emplacementId, aujourdhui));
    }

    /** Fin (exclue) des bons du recap : le mois en cours compris, jamais un mois a venir. */
    static LocalDate finDesBons(int annee, LocalDate aujourdhui) {
        LocalDate finAnnee = LocalDate.of(annee + 1, 1, 1);
        LocalDate moisSuivant = aujourdhui.withDayOfMonth(1).plusMonths(1);
        return moisSuivant.isBefore(finAnnee) ? moisSuivant : finAnnee;
    }

    /** Comme les ventes : les mois ecoules et le mois en cours, jamais un mois a venir (bon date dans le futur). */
    private long[] deductibles(int annee, String emplacementId, LocalDate aujourdhui) {
        long[] mois = new long[12];
        List<?> lignes = em.createNativeQuery(DEDUCTIBLE_SQL)
                .setParameter(1, java.sql.Date.valueOf(LocalDate.of(annee, 1, 1)))
                .setParameter(2, java.sql.Date.valueOf(finDesBons(annee, aujourdhui))).setParameter(3, emplacementId)
                .getResultList();
        for (Object o : lignes) {
            Object[] l = (Object[]) o;
            mois[((Number) l[0]).intValue() - 1] = ((Number) l[1]).longValue();
        }
        return mois;
    }
}
