package fileupload;

import java.util.List;
import javax.persistence.EntityManager;
import org.apache.commons.lang3.StringUtils;

/**
 * Plan du 17/12, point 7 : ligne de frais d'expedition d'une facture de grossiste (UBIPHARM : CIP 9905512, « Frais
 * expedition »).
 * <ul>
 * <li>le grossiste l'active sur sa fiche (« Ajout frais d'expédition ») avec le code de la ligne ;</li>
 * <li>a l'import, une ligne dont le code est EXACTEMENT ce code (espaces de bord et casse ignores ; 99055120 n'est pas
 * 9905512) n'est ni un produit ni une ligne a reconcilier : son montant (quantite x prix d'achat) est cumule ;</li>
 * <li>le HT de la facture ({@link MontantsBl}) comprend deja ces frais ; la commande, elle, n'a que les produits : le
 * BL est « Prêt » quand HT de la facture = montant de la commande + frais ({@link #montantAttendu}).</li>
 * </ul>
 * Case non cochee : rien ne change (la ligne reste une ligne inconnue, a reconcilier, comme avant).
 */
public final class FraisExpedition {

    public static final String CODE_DEFAUT = "9905512";

    private final boolean actif;
    private final String code;
    private long montant;
    private int lignes;

    public FraisExpedition(boolean actif, String code) {
        this.actif = actif;
        this.code = StringUtils.trimToNull(code);
    }

    /** Reglage du grossiste ; inactif si le grossiste est inconnu ou la colonne absente. */
    public static FraisExpedition du(EntityManager em, String grossisteId) {
        if (em == null || grossisteId == null) {
            return new FraisExpedition(false, null);
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> r = em
                    .createNativeQuery("SELECT bool_FRAIS_EXPEDITION, str_CODE_FRAIS_EXPEDITION"
                            + " FROM t_grossiste WHERE lg_GROSSISTE_ID = ?1")
                    .setParameter(1, grossisteId).getResultList();
            if (r.isEmpty() || r.get(0)[0] == null) {
                return new FraisExpedition(false, null);
            }
            Object a = r.get(0)[0];
            boolean actif = a instanceof Boolean ? (Boolean) a : ((Number) a).intValue() == 1;
            return new FraisExpedition(actif, (String) r.get(0)[1]);
        } catch (RuntimeException e) {
            return new FraisExpedition(false, null);
        }
    }

    /** Vrai si la ligne de ce code est la ligne de frais du grossiste. */
    public boolean estFrais(String codeLigne) {
        String c = StringUtils.trimToNull(codeLigne);
        return actif && code != null && c != null && c.equalsIgnoreCase(code);
    }

    /** Prend la ligne si c'est la ligne de frais (son montant est cumule) ; faux sinon (ligne ordinaire). */
    public boolean prendre(String codeLigne, long quantite, long prixAchat) {
        if (!estFrais(codeLigne)) {
            return false;
        }
        montant += quantite * prixAchat;
        lignes++;
        return true;
    }

    public long getMontant() {
        return montant;
    }

    public int getLignes() {
        return lignes;
    }

    /** Montant HT attendu de la facture : commande (produits) + frais. */
    public static long montantAttendu(long montantCommande, Long frais) {
        return montantCommande + (frais == null ? 0 : frais);
    }

    /** Code saisi sur la fiche : lettres et chiffres, 20 au plus ; vide = code par defaut ; illisible = null. */
    public static String codeValide(String brut) {
        String s = StringUtils.trimToEmpty(brut);
        if (s.isEmpty()) {
            return CODE_DEFAUT;
        }
        return s.matches("[A-Za-z0-9]{1,20}") ? s : null;
    }

    /** Range les frais lus sur la commande (NULL si le fichier n'a pas de ligne de frais). */
    public static void enregistrer(EntityManager em, String orderId, FraisExpedition f) {
        if (f == null || f.lignes == 0) {
            return;
        }
        em.createNativeQuery("UPDATE t_order SET int_FRAIS_EXPEDITION_IMPORT = ?1 WHERE lg_ORDER_ID = ?2")
                .setParameter(1, f.montant).setParameter(2, orderId).executeUpdate();
    }
}
