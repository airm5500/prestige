package rest.service.impl.caisse;

import dal.TBilletage;
import dal.TBilletageDetails;
import dal.TResumeCaisse;
import dal.TUser;
import dal.enumeration.TypeLog;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.LogService;
import util.Constant;
import util.NumberUtils;

/**
 * Plan du 03/12/2026, point 20 : correction du billetage d'une caisse cloturee (regles dans
 * {@link CorrectionBilletage}).
 * <ul>
 * <li>le billetage courant (t_billetage, t_billetage_details) prend les nouvelles valeurs : la Gestion de caisse, ses
 * relevés et l'analyse des ecarts le relisent, l'ecart y est recalcule ;</li>
 * <li>chaque correction est tracee (billetage_correction) : qui, quand, commentaire, avant / apres, ecart avant / apres
 * ; elle est aussi notee au journal ;</li>
 * <li>rien d'autre ne change : ni la recette, ni les mouvements de caisse, ni le solde du soir, ni le ticket Z.</li>
 * </ul>
 */
@Stateless
public class CorrectionBilletageService {

    private static final Logger LOG = Logger.getLogger(CorrectionBilletageService.class.getName());

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private LogService logService;

    private TBilletage billetageDe(String caisseId) {
        List<TBilletage> l = em.createQuery("SELECT b FROM TBilletage b WHERE b.ldCAISSEID = ?1 ORDER BY b.dtCREATED",
                TBilletage.class).setParameter(1, caisseId).getResultList();
        return l.size() == 1 ? l.get(0) : null;
    }

    private TBilletageDetails detailsDe(TBilletage b) {
        List<TBilletageDetails> l = em
                .createQuery("SELECT d FROM TBilletageDetails d WHERE d.lgBILLETAGEID.lgBILLETAGEID = ?1",
                        TBilletageDetails.class)
                .setParameter(1, b.getLgBILLETAGEID()).setMaxResults(1).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    private static int v(Integer i) {
        return i == null ? 0 : i;
    }

    /** Coupures du billetage courant ; sans detail (anciennes clotures), tout le montant en « autre ». */
    private static int[] coupures(TBilletage b, TBilletageDetails d) {
        if (d == null) {
            return new int[] { 0, 0, 0, 0, 0, b.getIntAMOUNT() == null ? 0 : b.getIntAMOUNT().intValue() };
        }
        return new int[] { v(d.getIntNBDIXMIL()), v(d.getIntNBCINQMIL()), v(d.getIntNBDEUXMIL()), v(d.getIntNBMIL()),
                v(d.getIntNBCINQCENT()), v(d.getIntAUTRE()) };
    }

    private int nombreCorrections(String caisseId) {
        return ((Number) em.createNativeQuery("SELECT COUNT(*) FROM billetage_correction WHERE ld_caisse_id = ?1")
                .setParameter(1, caisseId).getSingleResult()).intValue();
    }

    private static boolean fermee(TResumeCaisse c) {
        return c != null && !Constant.STATUT_IS_USING.equals(c.getStrSTATUT());
    }

    private static JSONObject version(int numero, String date, String auteur, String commentaire, int[] c, int total,
            int ecart) {
        return new JSONObject().put("numero", numero).put("date", date).put("auteur", auteur)
                .put("commentaire", commentaire).put("dixMille", c[0]).put("cinqMille", c[1]).put("deuxMille", c[2])
                .put("mille", c[3]).put("cinqCent", c[4]).put("autre", c[5]).put("total", total).put("ecart", ecart);
    }

    private static String nom(TUser u) {
        return u == null ? "" : (u.getStrFIRSTNAME() + " " + u.getStrLASTNAME()).trim();
    }

    /**
     * Billetage de la caisse et ses versions : version 0 = billetage de la cloture, puis une version par correction.
     * Lecture seule.
     */
    public JSONObject versions(String caisseId, boolean droit) {
        JSONObject json = new JSONObject();
        TResumeCaisse caisse = caisseId == null ? null : em.find(TResumeCaisse.class, caisseId);
        TBilletage b = caisse == null ? null : billetageDe(caisseId);
        if (caisse == null || b == null || !fermee(caisse)) {
            return json.put("success", false).put("msg", "Aucun billetage pour cette caisse.");
        }
        SimpleDateFormat f = new SimpleDateFormat("dd/MM/yyyy HH:mm");
        int soldeSoir = caisse.getIntSOLDESOIR() == null ? 0 : caisse.getIntSOLDESOIR();
        int[] courant = coupures(b, detailsDe(b));
        @SuppressWarnings("unchecked")
        List<Object[]> lignes = em.createNativeQuery("SELECT c.numero, c.created_at, c.user_id, c.commentaire,"
                + " c.dix_mille_avant, c.cinq_mille_avant, c.deux_mille_avant, c.mille_avant, c.cinq_cent_avant,"
                + " c.autre_avant, c.total_avant, c.ecart_avant, c.dix_mille_apres, c.cinq_mille_apres,"
                + " c.deux_mille_apres, c.mille_apres, c.cinq_cent_apres, c.autre_apres, c.total_apres, c.ecart_apres"
                + " FROM billetage_correction c WHERE c.ld_caisse_id = ?1 ORDER BY c.numero").setParameter(1, caisseId)
                .getResultList();
        JSONArray versions = new JSONArray();
        if (lignes.isEmpty()) {
            versions.put(version(0, b.getDtCREATED() == null ? "" : f.format(b.getDtCREATED()), nom(b.getLgUSERID()),
                    "Billetage de la clôture", courant, CorrectionBilletage.total(courant),
                    CorrectionBilletage.ecart(CorrectionBilletage.total(courant), soldeSoir)));
        } else {
            Object[] premiere = lignes.get(0);
            int[] origine = new int[6];
            for (int i = 0; i < 6; i++) {
                origine[i] = ((Number) premiere[4 + i]).intValue();
            }
            versions.put(version(0, b.getDtCREATED() == null ? "" : f.format(b.getDtCREATED()), nom(b.getLgUSERID()),
                    "Billetage de la clôture", origine, ((Number) premiere[10]).intValue(),
                    ((Number) premiere[11]).intValue()));
            for (Object[] l : lignes) {
                int[] apres = new int[6];
                for (int i = 0; i < 6; i++) {
                    apres[i] = ((Number) l[12 + i]).intValue();
                }
                TUser auteur = em.find(TUser.class, String.valueOf(l[2]));
                versions.put(version(((Number) l[0]).intValue(), f.format((Date) l[1]), nom(auteur),
                        String.valueOf(l[3]), apres, ((Number) l[18]).intValue(), ((Number) l[19]).intValue()));
            }
        }
        int total = b.getIntAMOUNT() == null ? 0 : b.getIntAMOUNT().intValue();
        return json.put("success", true).put("caisseId", caisseId).put("caissier", nom(caisse.getLgUSERID()))
                .put("attendu", CorrectionBilletage.attendu(soldeSoir)).put("billetage", total)
                .put("ecart", CorrectionBilletage.ecart(total, soldeSoir)).put("corrections", lignes.size())
                .put("maxCorrections", CorrectionBilletage.MAX_CORRECTIONS)
                .put("peutCorriger", droit && lignes.size() < CorrectionBilletage.MAX_CORRECTIONS)
                .put("versions", versions);
    }

    /**
     * Correction du billetage. La caisse est relue sous verrou : deux corrections envoyees en meme temps passent l'une
     * apres l'autre et la limite de 3 tient.
     *
     * @param apres
     *            les 6 coupures saisies (10 000, 5 000, 2 000, 1 000, 500, autre)
     */
    public JSONObject corriger(String caisseId, int[] apres, String commentaire, TUser user, boolean droit) {
        JSONObject json = new JSONObject();
        TResumeCaisse caisse = caisseId == null ? null
                : em.find(TResumeCaisse.class, caisseId, LockModeType.PESSIMISTIC_WRITE);
        TBilletage b = caisse == null ? null : billetageDe(caisseId);
        if (caisse == null || b == null) {
            return json.put("success", false).put("msg", "Aucun billetage pour cette caisse.");
        }
        TBilletageDetails d = detailsDe(b);
        int[] avant = coupures(b, d);
        int deja = nombreCorrections(caisseId);
        String refus = CorrectionBilletage.refus(droit, fermee(caisse), deja, commentaire, avant, apres);
        if (refus != null) {
            return json.put("success", false).put("msg", refus);
        }
        int soldeSoir = caisse.getIntSOLDESOIR() == null ? 0 : caisse.getIntSOLDESOIR();
        int totalAvant = b.getIntAMOUNT() == null ? CorrectionBilletage.total(avant) : b.getIntAMOUNT().intValue();
        int totalApres = CorrectionBilletage.total(apres);
        int ecartAvant = CorrectionBilletage.ecart(totalAvant, soldeSoir);
        int ecartApres = CorrectionBilletage.ecart(totalApres, soldeSoir);
        Date maintenant = new Date();
        int numero = deja + 1;
        String note = commentaire.trim();
        em.createNativeQuery("INSERT INTO billetage_correction (id, ld_caisse_id, numero, user_id, created_at,"
                + " commentaire, dix_mille_avant, cinq_mille_avant, deux_mille_avant, mille_avant, cinq_cent_avant,"
                + " autre_avant, total_avant, dix_mille_apres, cinq_mille_apres, deux_mille_apres, mille_apres,"
                + " cinq_cent_apres, autre_apres, total_apres, attendu, ecart_avant, ecart_apres) VALUES (?1, ?2, ?3,"
                + " ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23)")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, caisseId).setParameter(3, numero)
                .setParameter(4, user.getLgUSERID()).setParameter(5, maintenant).setParameter(6, note)
                .setParameter(7, avant[0]).setParameter(8, avant[1]).setParameter(9, avant[2])
                .setParameter(10, avant[3]).setParameter(11, avant[4]).setParameter(12, avant[5])
                .setParameter(13, totalAvant).setParameter(14, apres[0]).setParameter(15, apres[1])
                .setParameter(16, apres[2]).setParameter(17, apres[3]).setParameter(18, apres[4])
                .setParameter(19, apres[5]).setParameter(20, totalApres)
                .setParameter(21, CorrectionBilletage.attendu(soldeSoir)).setParameter(22, ecartAvant)
                .setParameter(23, ecartApres).executeUpdate();
        b.setIntAMOUNT((double) totalApres);
        b.setDtUPDATED(maintenant);
        em.merge(b);
        if (d == null) {
            d = new TBilletageDetails();
            d.setLgBILLETAGEDETAILSID(UUID.randomUUID().toString());
            d.setLgBILLETAGEID(b);
            d.setDtCREATED(maintenant);
            d.setLgCREATEDBY(user.getStrLOGIN());
        }
        d.setIntNBDIXMIL(apres[0]);
        d.setIntNBCINQMIL(apres[1]);
        d.setIntNBDEUXMIL(apres[2]);
        d.setIntNBMIL(apres[3]);
        d.setIntNBCINQCENT(apres[4]);
        d.setIntAUTRE(apres[5]);
        d.setDtUPDATED(maintenant);
        em.merge(d);
        try {
            logService.updateItem(user, caisseId,
                    "Correction n°" + numero + " du billetage de la caisse de " + nom(caisse.getLgUSERID()) + " par "
                            + nom(user) + " : " + NumberUtils.formatIntToString(totalAvant) + " → "
                            + NumberUtils.formatIntToString(totalApres) + ", écart "
                            + NumberUtils.formatIntToString(ecartAvant) + " → "
                            + NumberUtils.formatIntToString(ecartApres),
                    TypeLog.CLOTURE_CAISSE, caisse);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "Journal de la correction du billetage", e);
        }
        return json.put("success", true).put("numero", numero).put("billetage", totalApres).put("ecart", ecartApres)
                .put("ecartAvant", ecartAvant).put("msg", "Billetage corrigé (correction " + numero + " sur "
                        + CorrectionBilletage.MAX_CORRECTIONS + ").");
    }

    /** Nombre de corrections par caisse, pour le badge de la Gestion de caisse. */
    public int corrections(String caisseId) {
        try {
            return nombreCorrections(caisseId);
        } catch (RuntimeException e) {
            LOG.log(Level.FINE, "Corrections du billetage illisibles", e);
            return 0;
        }
    }
}
