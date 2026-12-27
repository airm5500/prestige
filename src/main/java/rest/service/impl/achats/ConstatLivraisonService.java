package rest.service.impl.achats;

import dal.TUser;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Suite du plan du 27/12, point 6 : constats remis au grossiste (produits, quantites, motif, date, livreur). Trace
 * seulement : aucune ecriture de stock, de BL ni de montant.
 */
@Stateless
public class ConstatLivraisonService {

    /** Code enregistre -> texte montre a l'ecran et sur le PDF. */
    public static final Map<String, String> MOTIFS = motifs();
    static final int LIGNES_MAX = 200;
    static final int QUANTITE_MAX = 99999;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private static Map<String, String> motifs() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("LIVRE_NON_FACTURE", "Livré non facturé");
        m.put("FACTURE_NON_LIVRE", "Facturé non livré");
        m.put("LIVRE_EN_TROP", "Livré en trop");
        m.put("PRODUIT_DIFFERENT", "Produit différent de la commande");
        m.put("ABIME", "Abîmé");
        m.put("PEREMPTION", "Périmé ou péremption trop courte");
        m.put("PRIX", "Écart de prix");
        m.put("AUTRE", "Autre");
        return java.util.Collections.unmodifiableMap(m);
    }

    private static JSONObject refus(String motif) {
        return new JSONObject().put("success", false).put("msg", motif);
    }

    private static String texte(JSONObject o, String cle) {
        return o.isNull(cle) ? "" : String.valueOf(o.get(cle)).trim();
    }

    /** Motif du refus d'une saisie, null si elle est bonne (le grossiste et les produits sont verifies en base). */
    static String controler(JSONObject c, LocalDate aujourdhui) {
        if (texte(c, "grossisteId").isEmpty()) {
            return "Choisissez le grossiste.";
        }
        LocalDate date;
        try {
            date = LocalDate.parse(texte(c, "transmisLe"));
        } catch (RuntimeException e) {
            return "Date de transmission absente ou invalide.";
        }
        if (date.isAfter(aujourdhui)) {
            return "La date de transmission est dans le futur.";
        }
        if (texte(c, "livreur").length() > 80 || texte(c, "bl").length() > 40
                || texte(c, "commentaire").length() > 500) {
            return "Texte trop long : livreur 80 caractères, BL 40, commentaire 500.";
        }
        JSONArray lignes = c.optJSONArray("lignes");
        if (lignes == null || lignes.length() == 0) {
            return "Ajoutez au moins un produit.";
        }
        if (lignes.length() > LIGNES_MAX) {
            return "Un constat est limité à " + LIGNES_MAX + " produits.";
        }
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject l = lignes.optJSONObject(i);
            if (l == null || texte(l, "produitId").isEmpty()) {
                return "Ligne " + (i + 1) + " : produit absent.";
            }
            int q;
            try {
                q = new java.math.BigDecimal(texte(l, "quantite")).intValueExact();
            } catch (ArithmeticException | NumberFormatException e) {
                return "Ligne " + (i + 1) + " : quantité invalide.";
            }
            if (q < 1 || q > QUANTITE_MAX) {
                return "Ligne " + (i + 1) + " : la quantité va de 1 à " + QUANTITE_MAX + ".";
            }
            if (!MOTIFS.containsKey(texte(l, "motif"))) {
                return "Ligne " + (i + 1) + " : choisissez un motif.";
            }
        }
        return null;
    }

    public static String numero(Object n) {
        return String.format("CL-%05d", ((Number) n).intValue());
    }

    private Query q(String sql, Object... params) {
        Query q = em.createNativeQuery(sql);
        for (int i = 0; i < params.length; i++) {
            q.setParameter(i + 1, params[i]);
        }
        return q;
    }

    /** Cree (identifiant inconnu : tire par l'ecran, un double envoi ne cree qu'un constat) ou modifie un constat. */
    public JSONObject enregistrer(JSONObject c, TUser user) {
        String motif = controler(c, LocalDate.now());
        if (motif != null) {
            return refus(motif);
        }
        String id = texte(c, "id"), emplacement = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        if (!id.matches("[0-9A-Za-z-]{8,40}")) {
            return refus("Identifiant du constat invalide : rouvrez la saisie.");
        }
        if (((Number) q("SELECT COUNT(*) FROM t_grossiste WHERE lg_GROSSISTE_ID = ?1", texte(c, "grossisteId"))
                .getSingleResult()).intValue() == 0) {
            return refus("Grossiste introuvable.");
        }
        List<Object[]> lignes = new ArrayList<>();
        JSONArray saisie = c.getJSONArray("lignes");
        for (int i = 0; i < saisie.length(); i++) {
            JSONObject l = saisie.getJSONObject(i);
            List<?> p = q("SELECT IFNULL(int_CIP, ''), IFNULL(str_NAME, '') FROM t_famille WHERE lg_FAMILLE_ID = ?1",
                    texte(l, "produitId")).getResultList();
            if (p.isEmpty()) {
                return refus("Ligne " + (i + 1) + " : produit introuvable.");
            }
            Object[] f = (Object[]) p.get(0);
            lignes.add(new Object[] { texte(l, "produitId"), f[0], f[1],
                    new java.math.BigDecimal(texte(l, "quantite")).intValueExact(), texte(l, "motif") });
        }
        String livreur = StringUtils.trimToNull(texte(c, "livreur")), bl = StringUtils.trimToNull(texte(c, "bl")),
                commentaire = StringUtils.trimToNull(texte(c, "commentaire"));
        List<?> avant = q("SELECT version, emplacement_id, annule_le FROM t_constat_livraison WHERE id = ?1 FOR UPDATE",
                id).getResultList();
        int version = 1;
        if (avant.isEmpty()) {
            q("INSERT INTO t_constat_livraison (id, grossiste_id, transmis_le, livreur, bl_ref, commentaire,"
                    + " emplacement_id, user_id, created_at, modifie_par, updated_at)"
                    + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NOW(), ?8, NOW())", id, texte(c, "grossisteId"),
                    texte(c, "transmisLe"), livreur, bl, commentaire, emplacement, user.getLgUSERID()).executeUpdate();
        } else {
            Object[] a = (Object[]) avant.get(0);
            if (!emplacement.equals(a[1])) {
                return refus("Constat introuvable.");
            }
            if (a[2] != null) {
                return refus("Ce constat a été annulé.");
            }
            version = ((Number) a[0]).intValue();
            if (version != c.optInt("version", 0)) {
                return refus("Ce constat a été modifié entre-temps : rouvrez-le avant de le corriger.");
            }
            version++;
            q("UPDATE t_constat_livraison SET grossiste_id = ?2, transmis_le = ?3, livreur = ?4, bl_ref = ?5,"
                    + " commentaire = ?6, modifie_par = ?7, updated_at = NOW(), version = ?8 WHERE id = ?1", id,
                    texte(c, "grossisteId"), texte(c, "transmisLe"), livreur, bl, commentaire, user.getLgUSERID(),
                    version).executeUpdate();
            q("DELETE FROM t_constat_livraison_ligne WHERE constat_id = ?1", id).executeUpdate();
        }
        int rang = 0;
        for (Object[] l : lignes) {
            q("INSERT INTO t_constat_livraison_ligne (id, constat_id, rang, famille_id, cip, nom, quantite, motif)"
                    + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)", UUID.randomUUID().toString(), id, ++rang, l[0], l[1],
                    l[2], l[3], l[4]).executeUpdate();
        }
        Object n = q("SELECT numero FROM t_constat_livraison WHERE id = ?1", id).getSingleResult();
        return new JSONObject().put("success", true).put("id", id).put("numero", numero(n)).put("version", version);
    }

    /**
     * Le constat reste en base, avec l'auteur et la date de l'annulation ; {@code version} : celle que l'ecran montre.
     */
    public JSONObject annuler(String id, int version, TUser user) {
        int n = q(
                "UPDATE t_constat_livraison SET annule_le = NOW(), annule_par = ?2 WHERE id = ?1 AND annule_le IS NULL"
                        + " AND emplacement_id = ?3 AND version = ?4",
                id, user.getLgUSERID(), user.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), version).executeUpdate();
        return n == 1 ? new JSONObject().put("success", true)
                : refus("Ce constat a été modifié ou annulé entre-temps : rouvrez-le avant de l'annuler.");
    }

    private static final String NOM = "TRIM(CONCAT_WS(' ', %1$s.str_FIRST_NAME, %1$s.str_LAST_NAME))";
    private static final String TETE = "SELECT c.id, c.numero, c.version, c.grossiste_id, g.str_LIBELLE,"
            + " DATE_FORMAT(c.transmis_le, '%d/%m/%Y'), DATE_FORMAT(c.transmis_le, '%Y-%m-%d'), IFNULL(c.livreur, ''),"
            + " IFNULL(c.bl_ref, ''), IFNULL(c.commentaire, ''), " + String.format(NOM, "u")
            + ", DATE_FORMAT(c.created_at, '%d/%m/%Y %H:%i'), IF(c.annule_le IS NULL, '', CONCAT('Annulé le ',"
            + " DATE_FORMAT(c.annule_le, '%d/%m/%Y %H:%i'), ' par ', IFNULL(" + String.format(NOM, "a") + ", ''))),"
            + " (SELECT COUNT(*) FROM t_constat_livraison_ligne l WHERE l.constat_id = c.id),"
            + " (SELECT IFNULL(SUM(l.quantite), 0) FROM t_constat_livraison_ligne l WHERE l.constat_id = c.id),"
            + " IF(c.version > 1, CONCAT('Modifié le ', DATE_FORMAT(c.updated_at, '%d/%m/%Y %H:%i'), ' par ',"
            + " IFNULL(" + String.format(NOM, "m") + ", '')), '')";
    private static final String SOURCE = " FROM t_constat_livraison c JOIN t_grossiste g ON g.lg_GROSSISTE_ID = c.grossiste_id"
            + " LEFT JOIN t_user u ON u.lg_USER_ID = c.user_id LEFT JOIN t_user a ON a.lg_USER_ID = c.annule_par"
            + " LEFT JOIN t_user m ON m.lg_USER_ID = c.modifie_par WHERE c.emplacement_id = ?1";

    private static JSONObject tete(Object[] r) {
        return new JSONObject().put("id", r[0]).put("numero", numero(r[1])).put("version", r[2])
                .put("grossisteId", r[3]).put("grossiste", r[4]).put("transmisLe", r[5]).put("transmisIso", r[6])
                .put("livreur", r[7]).put("bl", r[8]).put("commentaire", r[9]).put("auteur", r[10]).put("creeLe", r[11])
                .put("annule", r[12]).put("produits", r[13]).put("boites", r[14]).put("modifie", r[15]);
    }

    public JSONObject lister(String emplacement, String grossisteId, String recherche, int start, int limit) {
        List<Object> p = new ArrayList<>(List.of(emplacement));
        String ou = "";
        if (StringUtils.isNotBlank(grossisteId)) {
            p.add(grossisteId);
            ou += " AND c.grossiste_id = ?" + p.size();
        }
        if (StringUtils.isNotBlank(recherche)) {
            String r = recherche.trim();
            p.add("%" + r.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            String m = "?" + p.size();
            ou += " AND (c.bl_ref LIKE " + m + " OR c.livreur LIKE " + m + " OR EXISTS (SELECT 1 FROM"
                    + " t_constat_livraison_ligne l WHERE l.constat_id = c.id AND (l.cip LIKE " + m + " OR l.nom LIKE "
                    + m + "))";
            /* « CL-00012 » ou « 12 » : le numero du constat */
            String chiffres = r.toUpperCase(java.util.Locale.ROOT).replaceFirst("^CL-?", "");
            if (chiffres.matches("\\d{1,9}")) {
                p.add(Integer.parseInt(chiffres));
                ou += " OR c.numero = ?" + p.size();
            }
            ou += ")";
        }
        Object[] params = p.toArray();
        JSONArray data = new JSONArray();
        for (Object o : q(TETE + SOURCE + ou + " ORDER BY c.numero DESC", params).setFirstResult(Math.max(0, start))
                .setMaxResults(Math.min(200, Math.max(1, limit))).getResultList()) {
            data.put(tete((Object[]) o));
        }
        return new JSONObject().put("success", true).put("data", data).put("total",
                q("SELECT COUNT(*)" + SOURCE + ou, params).getSingleResult());
    }

    /** Un constat et ses lignes, ou null. */
    public JSONObject lire(String id, String emplacement) {
        List<?> l = q(TETE + SOURCE + " AND c.id = ?2", emplacement, id).getResultList();
        if (l.isEmpty()) {
            return null;
        }
        JSONArray lignes = new JSONArray();
        for (Object o : q(
                "SELECT famille_id, cip, nom, quantite, motif FROM t_constat_livraison_ligne WHERE constat_id = ?1"
                        + " ORDER BY rang",
                id).getResultList()) {
            Object[] r = (Object[]) o;
            lignes.put(new JSONObject().put("produitId", r[0]).put("cip", r[1]).put("nom", r[2]).put("quantite", r[3])
                    .put("motif", r[4])
                    .put("motifLibelle", MOTIFS.getOrDefault(String.valueOf(r[4]), String.valueOf(r[4]))));
        }
        return tete((Object[]) l.get(0)).put("lignes", lignes);
    }

    /** Tous les grossistes actifs : un constat ne depend pas d'une ligne « livre non facture ». */
    public JSONArray grossistes() {
        JSONArray data = new JSONArray();
        for (Object o : q("SELECT lg_GROSSISTE_ID, str_LIBELLE FROM t_grossiste WHERE str_STATUT = 'enable'"
                + " ORDER BY str_LIBELLE").getResultList()) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("id", r[0]).put("libelle", r[1]));
        }
        return data;
    }

    /** Produits actifs par code (CIP, code barres, code d'un grossiste) exact d'abord, puis par debut de CIP ou nom. */
    public JSONArray produits(String recherche) {
        JSONArray data = new JSONArray();
        String r = StringUtils.trimToEmpty(recherche);
        if (r.length() < 2) {
            return data;
        }
        String colonnes = "SELECT DISTINCT f.lg_FAMILLE_ID, IFNULL(f.int_CIP, ''), IFNULL(f.str_NAME, '') FROM t_famille f";
        List<?> l = q(colonnes
                + " WHERE f.str_STATUT = 'enable' AND (f.int_CIP = ?1 OR f.int_EAN13 = ?1 OR f.code_ean_fabriquant = ?1 OR f.lg_FAMILLE_ID IN"
                + " (SELECT g.lg_FAMILLE_ID FROM t_famille_grossiste g WHERE g.str_CODE_ARTICLE = ?1)) ORDER BY 3", r)
                        .setMaxResults(20).getResultList();
        if (l.isEmpty()) {
            String s = r.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
            l = q(colonnes + " WHERE f.str_STATUT = 'enable' AND (f.int_CIP LIKE ?1 OR f.str_NAME LIKE ?2) ORDER BY 3",
                    s + "%", "%" + s + "%").setMaxResults(20).getResultList();
        }
        for (Object o : l) {
            Object[] f = (Object[]) o;
            data.put(new JSONObject().put("id", f[0]).put("cip", f[1]).put("nom", f[2]));
        }
        return data;
    }
}
