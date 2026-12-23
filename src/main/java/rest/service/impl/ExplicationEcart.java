package rest.service.impl;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;

/**
 * Demande mobile 89 : regles de l'explication d'un ecart de pointage, sans base. Motif d'une liste fermee, produit
 * confondu seulement avec CONFUSION, commentaire facultatif ramene a une ligne, jamais tronque : trop long, il est
 * refuse. Le texte du commentaire ne figure dans aucun message ni journal.
 */
public final class ExplicationEcart {

    /** Longueur de la colonne t_reception_explication.commentaire, comptee apres nettoyage. */
    public static final int LONGUEUR_MAX = 200;
    public static final String CONFUSION = "CONFUSION";

    private static final Map<String, String> MOTIFS;
    static {
        Map<String, String> m = new LinkedHashMap<>();
        m.put(CONFUSION, "Confusion avec un autre produit");
        m.put("ERREUR_VENTE", "Erreur à la vente");
        m.put("ERREUR_LIVRAISON", "Erreur de livraison / réception");
        m.put("CASSE_PERIME", "Casse ou périmé");
        m.put("AUTRE", "Autre");
        MOTIFS = Collections.unmodifiableMap(m);
    }

    /** Motif retenu, ligne confondue (null si aucune) et commentaire (null si vide) ; ou le refus. */
    public final String motif;
    public final String detailConfondu;
    public final String commentaire;
    public final String codeRefus;
    public final String refus;

    private ExplicationEcart(String motif, String detailConfondu, String commentaire, String codeRefus, String refus) {
        this.motif = motif;
        this.detailConfondu = detailConfondu;
        this.commentaire = commentaire;
        this.codeRefus = codeRefus;
        this.refus = refus;
    }

    public static Map<String, String> motifs() {
        return MOTIFS;
    }

    /** Libelle montre a l'ecran et dans les editions ; le code lui-meme s'il est inconnu. */
    public static String libelle(String motif) {
        return MOTIFS.getOrDefault(motif, StringUtils.defaultString(motif));
    }

    private static ExplicationEcart refuser(String code, String msg) {
        return new ExplicationEcart(null, null, null, code, msg);
    }

    /**
     * Corps du PUT controle. L'appartenance de la ligne confondue au meme BL se controle ensuite en base.
     *
     * @param detailId
     *            ligne expliquee
     */
    public static ExplicationEcart lire(JSONObject corps, String detailId) {
        Object m = corps.opt("motif");
        if (!(m instanceof String) || !MOTIFS.containsKey(m)) {
            return refuser("MOTIF", "Motif de l'écart inconnu.");
        }
        String confondu = null;
        if (CONFUSION.equals(m)) {
            Object d = corps.opt("detailConfonduId");
            if (d != null && !JSONObject.NULL.equals(d) && !(d instanceof String)) {
                return refuser("LIGNE_CONFONDUE", "Le produit confondu doit être une autre ligne de ce BL.");
            }
            confondu = d instanceof String ? StringUtils.trimToNull((String) d) : null;
            if (confondu != null && confondu.equalsIgnoreCase(detailId)) {
                return refuser("LIGNE_CONFONDUE", "Le produit confondu doit être une autre ligne de ce BL.");
            }
        }
        Object c = corps.opt("commentaire");
        if (c != null && !JSONObject.NULL.equals(c) && !(c instanceof String)) {
            return refuser("COMMENTAIRE", "Commentaire invalide.");
        }
        String brut = c instanceof String ? (String) c : null;
        if (CommentairesInventaire.seulementCaracteresRetires(brut)) {
            return refuser("COMMENTAIRE", "Les émojis et symboles spéciaux ne sont pas acceptés dans le commentaire.");
        }
        String texte = CommentairesInventaire.nettoyer(brut);
        if (texte != null && texte.codePointCount(0, texte.length()) > LONGUEUR_MAX) {
            return refuser("COMMENTAIRE", "Commentaire trop long : " + LONGUEUR_MAX + " caractères au plus.");
        }
        return new ExplicationEcart((String) m, confondu, texte, null, null);
    }
}
