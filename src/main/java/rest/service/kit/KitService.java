package rest.service.kit;

import dal.Kit;
import dal.KitComposant;
import dal.TFamille;
import dal.TUser;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import dal.enumeration.TypeLog;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.LogService;
import rest.service.kit.KitRegles.Composant;

/**
 * Vente par kit (05/12/2026) : gestion des kits (menu « Kits »).
 * <ul>
 * <li>un kit jamais utilise dans une vente se modifie sur place et peut etre supprime ;</li>
 * <li>un kit deja utilise (vente en cours, vendue ou annulee) ne se modifie pas : la modification cree la version
 * suivante et archive l'ancienne, qui reste lisible ; il ne se supprime pas, il se desactive ;</li>
 * <li>le code ne designe qu'un kit non archive, et ne doit pas commencer un code produit (CIP, EAN, code grossiste,
 * PSCODE) : a la vente le produit est cherche d'abord, le kit ensuite.</li>
 * </ul>
 */
@Stateless
public class KitService {

    private static final Logger LOG = Logger.getLogger(KitService.class.getName());
    private static final DateTimeFormatter FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @Resource
    private SessionContext contexte;
    @EJB
    private LogService logService;

    /*
     * Retour du 06/12/2026 (point 4) : chaque creation, modification, nouvelle version, activation, desactivation et
     * suppression d'un kit est ecrite au journal (type « Kits », reference = code du kit), dans la meme transaction :
     * une operation refusee ou annulee ne laisse pas de ligne.
     */
    private void journal(TUser u, Kit k, String description, String detail) {
        if (u == null) {
            return;
        }
        logService.journaliser(u, k.getCode(), StringUtils.left(description, 200), TypeLog.KIT, k,
                StringUtils.left(detail, 2000));
    }

    /** Composants lisibles : « CIP nom x quantite ; ... ». */
    private static String texteComposants(List<KitComposant> l) {
        StringBuilder b = new StringBuilder();
        for (KitComposant c : l) {
            if (b.length() > 0) {
                b.append(" ; ");
            }
            b.append(c.getProduit().getIntCIP()).append(' ').append(c.getProduit().getStrNAME()).append(" x")
                    .append(c.getQuantite());
        }
        return b.toString();
    }

    /** Ce qui change : code, nom, produits (avant -> apres). */
    private static String ecarts(String codeAvant, String nomAvant, String compoAvant, Kit apres) {
        List<String> l = new ArrayList<>();
        if (!StringUtils.equals(codeAvant, apres.getCode())) {
            l.add("Code : " + codeAvant + " -> " + apres.getCode());
        }
        if (!StringUtils.equals(nomAvant, apres.getLibelle())) {
            l.add("Nom : " + nomAvant + " -> " + apres.getLibelle());
        }
        String compoApres = texteComposants(apres.getComposants());
        if (!StringUtils.equals(compoAvant, compoApres)) {
            l.add("Produits : " + compoAvant + " -> " + compoApres);
        }
        return String.join(" | ", l);
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static String date(LocalDateTime d) {
        return d == null ? "" : d.format(FORMAT);
    }

    private String emplacement(TUser u) {
        return u != null && u.getLgEMPLACEMENTID() != null ? u.getLgEMPLACEMENTID().getLgEMPLACEMENTID() : "1";
    }

    private String nomUtilisateur(String userId) {
        if (StringUtils.isBlank(userId)) {
            return "";
        }
        TUser u = em.find(TUser.class, userId);
        return u == null ? userId
                : (StringUtils.trimToEmpty(u.getStrFIRSTNAME()) + " " + StringUtils.trimToEmpty(u.getStrLASTNAME()))
                        .trim();
    }

    /** Le kit (toutes versions de la lignee) a-t-il deja servi dans une vente, meme en cours ou annulee ? */
    public boolean dejaUtilise(Kit k) {
        Number n = (Number) em
                .createNativeQuery("SELECT COUNT(*) FROM kit_vente v JOIN kit k ON k.id = v.kit_id"
                        + " WHERE k.id = ?1 OR k.kit_racine_id = ?2 OR k.id = ?2")
                .setParameter(1, k.getId()).setParameter(2, k.racine()).getSingleResult();
        return n.longValue() > 0;
    }

    /** Nombre de kits vendus (ventes closes, non annulees) de cette version. */
    private long vendus(Kit k) {
        Number n = (Number) em
                .createNativeQuery(
                        "SELECT COALESCE(SUM(nombre), 0) FROM kit_vente WHERE kit_id = ?1" + " AND statut = 'VENDU'")
                .setParameter(1, k.getId()).getSingleResult();
        return n.longValue();
    }

    /** Stock vendable de chaque composant a l'emplacement (0 si aucune ligne de stock). */
    private Map<String, Integer> stocks(Kit k, String emplacementId) {
        Map<String, Integer> m = new HashMap<>();
        for (KitComposant c : k.getComposants()) {
            List<?> r = em.createNativeQuery("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1"
                    + " AND lg_EMPLACEMENT_ID = ?2 AND str_STATUT = 'enable' ORDER BY int_NUMBER_AVAILABLE DESC")
                    .setParameter(1, c.getProduit().getLgFAMILLEID()).setParameter(2, emplacementId).setMaxResults(1)
                    .getResultList();
            m.put(c.getProduit().getLgFAMILLEID(),
                    r.isEmpty() || r.get(0) == null ? 0 : ((Number) r.get(0)).intValue());
        }
        return m;
    }

    public int disponibilite(Kit k, String emplacementId) {
        Map<String, Integer> s = stocks(k, emplacementId);
        List<Integer> st = new ArrayList<>();
        List<Integer> qt = new ArrayList<>();
        for (KitComposant c : k.getComposants()) {
            st.add(s.get(c.getProduit().getLgFAMILLEID()));
            qt.add(c.getQuantite());
        }
        return KitRegles.disponibilite(st, qt);
    }

    public static List<Composant> composants(Kit k) {
        List<Composant> l = new ArrayList<>();
        for (KitComposant c : k.getComposants()) {
            l.add(new Composant(c.getProduit().getLgFAMILLEID(), c.getQuantite()));
        }
        return l;
    }

    private JSONObject resume(Kit k, String emplacementId) {
        JSONArray comp = new JSONArray();
        Map<String, Integer> s = stocks(k, emplacementId);
        int prix = 0;
        for (KitComposant c : k.getComposants()) {
            TFamille f = c.getProduit();
            int pu = f.getIntPRICE() == null ? 0 : f.getIntPRICE();
            prix += pu * c.getQuantite();
            comp.put(new JSONObject().put("produitId", f.getLgFAMILLEID()).put("cip", f.getIntCIP())
                    .put("libelle", f.getStrNAME()).put("quantite", c.getQuantite()).put("prixUnitaire", pu)
                    .put("stock", s.get(f.getLgFAMILLEID())).put("actif", "enable".equals(f.getStrSTATUT())));
        }
        return new JSONObject().put("id", k.getId()).put("racineId", k.racine()).put("version", k.getVersion())
                .put("code", k.getCode()).put("libelle", k.getLibelle()).put("statut", k.getStatut())
                .put("origine", k.getOrigine()).put("motif", StringUtils.defaultString(k.getMotif()))
                .put("creePar", nomUtilisateur(k.getCreePar())).put("creeLe", date(k.getCreeLe()))
                .put("modifiePar", nomUtilisateur(k.getModifiePar())).put("modifieLe", date(k.getModifieLe()))
                .put("composants", comp).put("nbComposants", comp.length()).put("prixKit", prix)
                .put("disponible", disponibilite(k, emplacementId)).put("vendus", vendus(k));
    }

    /** Kits non archives (ou toutes les versions avec archives=true), filtres par code ou nom. */
    public JSONObject lister(TUser u, String query, boolean archives) {
        JSONArray data = new JSONArray();
        try {
            String q = "%" + StringUtils.trimToEmpty(query).toUpperCase(java.util.Locale.ROOT) + "%";
            List<Kit> kits = em.createQuery(
                    "SELECT k FROM Kit k WHERE (?1 = TRUE OR k.statut NOT IN ('ARCHIVE', 'SUPPRIME'))"
                            + " AND (UPPER(k.code) LIKE ?2 OR UPPER(k.libelle) LIKE ?2) ORDER BY k.libelle, k.version DESC",
                    Kit.class).setParameter(1, archives).setParameter(2, q).setMaxResults(500).getResultList();
            String emp = emplacement(u);
            for (Kit k : kits) {
                data.put(resume(k, emp));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "liste des kits", e);
            return refus("Erreur : la liste des kits n'a pas pu être lue.");
        }
        return new JSONObject().put("success", true).put("total", data.length()).put("data", data);
    }

    /** Un kit et toutes les versions de sa lignee (les archivees restent lisibles). */
    public JSONObject detail(TUser u, Long id) {
        Kit k = id == null ? null : em.find(Kit.class, id);
        if (k == null) {
            return refus("Ce kit n'existe plus : actualisez la liste.");
        }
        String emp = emplacement(u);
        JSONArray versions = new JSONArray();
        for (Kit v : em.createQuery("SELECT k FROM Kit k WHERE k.id = ?1 OR k.kitRacineId = ?1 ORDER BY k.version DESC",
                Kit.class).setParameter(1, k.racine()).getResultList()) {
            versions.put(resume(v, emp));
        }
        return new JSONObject().put("success", true).put("data",
                resume(k, emp).put("versions", versions).put("dejaUtilise", dejaUtilise(k)));
    }

    /** Motif du refus si le code commence un code produit (il serait masque par le produit a la vente). */
    private String refusCodeProduit(String code) {
        List<?> r = em
                .createNativeQuery("SELECT f.str_NAME FROM t_famille f"
                        + " LEFT JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                        + " WHERE f.str_STATUT = 'enable' AND (f.int_CIP LIKE ?1 OR f.int_EAN13 LIKE ?1"
                        + " OR g.str_CODE_ARTICLE LIKE ?1 OR UPPER(f.str_PSCODE) LIKE ?1) LIMIT 1")
                .setParameter(1, code.replace("%", "").replace("_", "\\_") + "%").getResultList();
        return r.isEmpty() ? null : "Ce code est déjà celui d'un produit (ou le début de son code) : « " + r.get(0)
                + " ». Choisissez un autre code, par exemple KIT-…";
    }

    private List<Composant> lireComposants(JSONArray a) {
        List<Composant> l = new ArrayList<>();
        if (a != null) {
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                l.add(o == null ? null : new Composant(StringUtils.trimToNull(o.optString("produitId", null)),
                        o.optInt("quantite", 0)));
            }
        }
        return l;
    }

    /**
     * Cree (id absent) ou modifie un kit. Corps : code, libelle, origine (MAIN ou PAIRE), motif, composants
     * [{produitId, quantite}]. Un kit deja utilise donne une nouvelle version ; l'ancienne est archivee.
     */
    public JSONObject enregistrer(TUser u, Long id, JSONObject corps) {
        try {
            String code = KitRegles.normaliserCode(corps.optString("code", ""));
            String libelle = StringUtils.trimToEmpty(corps.optString("libelle", ""));
            List<Composant> comp = lireComposants(corps.optJSONArray("composants"));
            String refus = KitRegles.refusCode(code);
            if (refus == null) {
                refus = KitRegles.refusLibelle(libelle);
            }
            if (refus == null) {
                refus = KitRegles.refusComposants(comp);
            }
            if (refus != null) {
                return refus(refus);
            }
            List<TFamille> produits = new ArrayList<>();
            for (Composant c : comp) {
                TFamille f = em.find(TFamille.class, c.produitId);
                if (f == null || !"enable".equals(f.getStrSTATUT())) {
                    return refus("Un produit du kit n'existe pas ou est désactivé : retirez-le du kit.");
                }
                produits.add(f);
            }
            Kit ancien = null;
            if (id != null) {
                ancien = em.find(Kit.class, id, LockModeType.PESSIMISTIC_WRITE);
                if (ancien == null) {
                    return refus("Ce kit n'existe plus : actualisez la liste.");
                }
                if (Kit.ARCHIVE.equals(ancien.getStatut())) {
                    return refus("Cette version est archivée : modifiez la version en cours du kit.");
                }
                if (Kit.SUPPRIME.equals(ancien.getStatut())) {
                    return refus("Ce kit est supprimé : il ne se modifie plus.");
                }
            }
            String codeAncien = ancien == null ? null : ancien.getCode();
            if (!code.equals(codeAncien)) {
                Number pris = (Number) em.createNativeQuery("SELECT COUNT(*) FROM kit WHERE code_actif = ?1")
                        .setParameter(1, code).getSingleResult();
                if (pris.longValue() > 0) {
                    return refus("Ce code est déjà celui d'un autre kit.");
                }
                String r = refusCodeProduit(code);
                if (r != null) {
                    return refus(r);
                }
            }
            String origine = Kit.ORIGINE_PAIRE.equals(corps.optString("origine")) ? Kit.ORIGINE_PAIRE
                    : Kit.ORIGINE_MAIN;
            String motif = StringUtils.left(StringUtils.trimToNull(corps.optString("motif", null)), 250);
            String userId = u == null ? null : u.getLgUSERID();
            if (ancien == null) {
                Kit k = new Kit();
                k.setCode(code);
                k.setLibelle(libelle);
                k.setOrigine(origine);
                k.setMotif(motif);
                k.setCreePar(userId);
                k.setStatut(Kit.ACTIF);
                remplirComposants(k, comp, produits);
                em.persist(k);
                em.flush();
                journal(u, k, "Création du kit " + k.getCode() + " « " + libelle + " »",
                        "Produits : " + texteComposants(k.getComposants()));
                return new JSONObject().put("success", true).put("msg", "Kit créé.").put("id", k.getId());
            }
            boolean memes = code.equals(ancien.getCode()) && libelle.equals(ancien.getLibelle())
                    && KitRegles.memesComposants(composants(ancien), comp);
            if (memes) {
                return new JSONObject().put("success", true).put("msg", "Aucun changement.").put("id", ancien.getId());
            }
            String codeAvant = ancien.getCode();
            String nomAvant = ancien.getLibelle();
            String compoAvant = texteComposants(ancien.getComposants());
            if (!dejaUtilise(ancien)) {
                ancien.setCode(code);
                ancien.setStatut(ancien.getStatut());
                ancien.setLibelle(libelle);
                ancien.setMotif(motif);
                ancien.setModifiePar(userId);
                ancien.setModifieLe(LocalDateTime.now());
                ancien.getComposants().clear();
                em.flush();
                remplirComposants(ancien, comp, produits);
                em.flush();
                journal(u, ancien, "Modification du kit " + ancien.getCode() + " (version " + ancien.getVersion() + ")",
                        ecarts(codeAvant, nomAvant, compoAvant, ancien));
                return new JSONObject().put("success", true).put("msg", "Kit modifié.").put("id", ancien.getId());
            }
            String statut = ancien.getStatut();
            ancien.setStatut(Kit.ARCHIVE);
            ancien.setModifiePar(userId);
            ancien.setModifieLe(LocalDateTime.now());
            em.flush();
            Kit k = new Kit();
            k.setKitRacineId(ancien.racine());
            k.setVersion(ancien.getVersion() + 1);
            k.setCode(code);
            k.setLibelle(libelle);
            k.setOrigine(ancien.getOrigine());
            k.setMotif(motif);
            k.setCreePar(userId);
            k.setStatut(statut);
            remplirComposants(k, comp, produits);
            em.persist(k);
            em.flush();
            journal(u, k, "Nouvelle version " + k.getVersion() + " du kit " + k.getCode() + " (déjà vendu, version "
                    + ancien.getVersion() + " archivée)", ecarts(codeAvant, nomAvant, compoAvant, k));
            return new JSONObject().put("success", true).put("id", k.getId()).put("version", k.getVersion()).put("msg",
                    "Kit déjà vendu : version " + k.getVersion() + " créée, la version " + ancien.getVersion()
                            + " est archivée et reste lisible.");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "enregistrement d'un kit", e);
            contexte.setRollbackOnly();
            return refus("Erreur : le kit n'a pas été enregistré.");
        }
    }

    private void remplirComposants(Kit k, List<Composant> comp, List<TFamille> produits) {
        for (int i = 0; i < comp.size(); i++) {
            KitComposant c = new KitComposant();
            c.setKit(k);
            c.setProduit(produits.get(i));
            c.setQuantite(comp.get(i).quantite);
            c.setRang(i);
            k.getComposants().add(c);
        }
    }

    /** Active ou desactive la version en cours (un kit desactive ne s'ajoute plus a une vente). */
    public JSONObject activer(TUser u, Long id, boolean actif) {
        Kit k = id == null ? null : em.find(Kit.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (k == null || Kit.ARCHIVE.equals(k.getStatut()) || Kit.SUPPRIME.equals(k.getStatut())) {
            return refus("Ce kit n'existe plus ou cette version est archivée : actualisez la liste.");
        }
        String avant = k.getStatut();
        k.setStatut(actif ? Kit.ACTIF : Kit.INACTIF);
        k.setModifiePar(u == null ? null : u.getLgUSERID());
        k.setModifieLe(LocalDateTime.now());
        if (!avant.equals(k.getStatut())) {
            journal(u, k, (actif ? "Activation" : "Désactivation") + " du kit " + k.getCode() + " (version "
                    + k.getVersion() + ")", "État : " + avant + " -> " + k.getStatut());
        }
        return new JSONObject().put("success", true).put("msg", actif ? "Kit activé." : "Kit désactivé.");
    }

    /**
     * Retour du 06/12/2026 (point 3) : supprime un kit (droit P_KIT_MODIFIER). Jamais utilise dans une vente : retire
     * de la base, comme avant. Deja vendu : la version en cours passe a l'etat SUPPRIME (code libere, plus vendable,
     * plus dans la liste) ; ses versions et ses ventes restent lisibles (« Versions archivees », etat des ventes par
     * kit).
     */
    public JSONObject supprimer(TUser u, Long id) {
        Kit k = id == null ? null : em.find(Kit.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (k == null || Kit.SUPPRIME.equals(k.getStatut())) {
            return refus("Ce kit n'existe plus : actualisez la liste.");
        }
        if (Kit.ARCHIVE.equals(k.getStatut())) {
            return refus("Cette version est archivée : supprimez la version en cours du kit.");
        }
        String detail = "Version " + k.getVersion() + ", « " + k.getLibelle() + " », produits : "
                + texteComposants(k.getComposants());
        if (dejaUtilise(k) || k.getVersion() > 1) {
            k.setStatut(Kit.SUPPRIME);
            k.setModifiePar(u == null ? null : u.getLgUSERID());
            k.setModifieLe(LocalDateTime.now());
            em.flush();
            journal(u, k, "Suppression du kit " + k.getCode() + " (déjà vendu : il ne se vend plus, ses ventes restent"
                    + " lisibles)", detail);
            return new JSONObject().put("success", true).put("msg",
                    "Kit supprimé : il ne se vend plus ; ses versions et ses ventes restent lisibles.");
        }
        journal(u, k, "Suppression du kit " + k.getCode() + " (jamais vendu : retiré)", detail);
        em.remove(k);
        return new JSONObject().put("success", true).put("msg", "Kit supprimé.");
    }

    /** Kit non archive portant ce code (null si aucun). */
    public Kit parCode(String code) {
        List<Kit> l = em.createQuery("SELECT k FROM Kit k WHERE k.codeActif = ?1", Kit.class)
                .setParameter(1, KitRegles.normaliserCode(code)).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }
}
