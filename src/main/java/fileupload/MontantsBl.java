package fileupload;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;
import java.util.TreeMap;

/**
 * Demande du 01/12 (lot C) : montants d'en-tete d'un BL importe, calcules depuis les lignes du fichier, comme au pied
 * de la facture du grossiste :
 * <ul>
 * <li>HT = somme des quantites payees x prix d'achat (une ligne d'unites gratuites n'ajoute rien) ;</li>
 * <li>TVA = somme, par taux, de l'arrondi a l'unite (au plus proche, la moitie vers le haut) de (base HT du taux x taux
 * / 100).</li>
 * </ul>
 * Un taux illisible, negatif ou superieur a 100 rend la TVA inconnue ({@code null}) : le BL ne peut alors pas etre cree
 * en lot (« Créer BL » reste possible).
 */
public final class MontantsBl {

    private static final BigDecimal CENT = BigDecimal.valueOf(100);

    /** Base HT par taux ; cle null = taux illisible. */
    private final Map<BigDecimal, Long> bases = new TreeMap<>();
    private long ht;
    private boolean tauxIllisible;

    /** Ajoute une ligne : quantite payee, prix d'achat unitaire, taux brut du fichier. */
    public void ajouter(long quantite, long prixAchat, String tauxBrut) {
        long base = quantite * prixAchat;
        ht += base;
        BigDecimal taux = taux(tauxBrut);
        if (taux == null) {
            tauxIllisible = true;
            return;
        }
        bases.merge(taux, base, Long::sum);
    }

    public long getHt() {
        return ht;
    }

    /** TVA arrondie par taux, ou null si un taux est illisible. */
    public Long getTva() {
        if (tauxIllisible) {
            return null;
        }
        long tva = 0;
        for (Map.Entry<BigDecimal, Long> e : bases.entrySet()) {
            tva += tvaDuTaux(e.getValue(), e.getKey());
        }
        return tva;
    }

    /**
     * Range les montants sur la commande (colonnes t_order.int_MHT_BL_IMPORT et int_TVA_BL_IMPORT, lues par la creation
     * des BL en lot) ; rien si les montants sont inconnus. TVA inconnue : HT seul.
     */
    public static void enregistrer(javax.persistence.EntityManager em, String orderId, MontantsBl m) {
        if (m == null) {
            return;
        }
        Long tva = m.getTva();
        if (tva == null) {
            em.createNativeQuery(
                    "UPDATE t_order SET int_MHT_BL_IMPORT = ?1, int_TVA_BL_IMPORT = NULL WHERE lg_ORDER_ID = ?2")
                    .setParameter(1, m.getHt()).setParameter(2, orderId).executeUpdate();
        } else {
            em.createNativeQuery(
                    "UPDATE t_order SET int_MHT_BL_IMPORT = ?1, int_TVA_BL_IMPORT = ?2 WHERE lg_ORDER_ID = ?3")
                    .setParameter(1, m.getHt()).setParameter(2, tva).setParameter(3, orderId).executeUpdate();
        }
    }

    /** Arrondi de (base x taux / 100), la moitie vers le haut (vers zero pour une base negative : jamais le cas). */
    static long tvaDuTaux(long base, BigDecimal taux) {
        return BigDecimal.valueOf(base).multiply(taux).divide(CENT, 0, RoundingMode.HALF_UP).longValueExact();
    }

    /** Taux lu : « 18 », « 18.0 », « 9,0 », « 18 % » ; absent, vide, illisible, negatif ou &gt; 100 = null. */
    public static BigDecimal taux(String brut) {
        if (brut == null) {
            return null;
        }
        String s = brut.replace('%', ' ').replace(',', '.').trim();
        try {
            BigDecimal t = new BigDecimal(s).stripTrailingZeros();
            if (t.signum() < 0 || t.compareTo(CENT) > 0) {
                return null;
            }
            return t.signum() == 0 ? BigDecimal.ZERO : t;
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
