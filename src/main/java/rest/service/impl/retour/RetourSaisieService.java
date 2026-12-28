package rest.service.impl.retour;

import dal.TBonLivraison;
import dal.TBonLivraisonDetail;
import dal.TMotifRetour;
import dal.TRetourFournisseur;
import dal.TRetourFournisseurDetail;
import dal.TUser;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.RefusMetier;
import rest.service.impl.LotsBonLivraison;
import rest.service.impl.ManquantsReceptionService;
import rest.service.impl.RetourAttenteService;
import rest.service.impl.RetourEtats;
import rest.service.impl.RetourPharmaMl;
import rest.service.impl.achats.LivreNonFactureService;
import util.DateConverter;

/**
 * Fenetre « Deux volets » du retour fournisseur (28/12) : lecture d'un BL ou d'un retour avec ses produits, et
 * enregistrement de tout le retour en une fois (tout ou rien). Rien ne sort du stock ici : la validation, la mise en
 * attente et les autres etats gardent leurs services.
 */
@Stateless
public class RetourSaisieService {

    private static final int COMMENTAIRE_MAX = 255, QUANTITE_MAX = 999999;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private RetourAttenteService retourAttente;

    /** Le retour demande (id), ou un BL pour un nouveau retour (blId) : en-tete, produits du BL, lignes, motifs. */
    public JSONObject lire(String id, String blId, TUser user, boolean valideur) {
        em.flush();
        TRetourFournisseur r = null;
        TBonLivraison bl;
        if (StringUtils.isNotBlank(id)) {
            r = em.find(TRetourFournisseur.class, id.trim());
            if (r == null) {
                throw new RefusMetier("Retour introuvable : actualisez la liste.");
            }
            bl = r.getLgBONLIVRAISONID();
        } else {
            bl = bonClos(blId);
        }
        JSONObject o = new JSONObject().put("success", true);
        List<TRetourFournisseurDetail> details = r == null ? Collections.emptyList()
                : details(em, r.getLgRETOURFRSID());
        if (r != null) {
            o.put("retour", entete(r, details, user, valideur));
        }
        if (bl != null) {
            boolean commande = bl.getLgORDERID() != null && bl.getLgORDERID().getLgGROSSISTEID() != null;
            o.put("bl",
                    new JSONObject().put("id", bl.getLgBONLIVRAISONID()).put("ref", bl.getStrREFLIVRAISON())
                            .put("grossiste", commande ? bl.getLgORDERID().getLgGROSSISTEID().getStrLIBELLE() : "")
                            .put("pharmaMl",
                                    commande && StringUtils
                                            .isNotBlank(bl.getLgORDERID().getLgGROSSISTEID().getStrURLPHARMAML()))
                            .put("date", bl.getDtDATELIVRAISON() == null ? ""
                                    : new java.text.SimpleDateFormat("dd/MM/yyyy").format(bl.getDtDATELIVRAISON())));
        }
        String empl = (r == null || r.getLgUSERID() == null ? user : r.getLgUSERID()).getLgEMPLACEMENTID()
                .getLgEMPLACEMENTID();
        o.put("produits", bl == null ? new JSONArray() : produits(bl, r == null ? "" : r.getLgRETOURFRSID(), empl));
        o.put("motifs", motifs(details));
        return o;
    }

    /** BL entres en stock, du plus recent au plus ancien ; texte : une partie du numero ou du grossiste. */
    @SuppressWarnings("unchecked")
    public JSONObject bons(String texte) {
        String t = StringUtils.trimToNull(texte);
        javax.persistence.Query q = em.createNativeQuery("SELECT b.lg_BON_LIVRAISON_ID, b.str_REF_LIVRAISON,"
                + " g.str_LIBELLE, DATE_FORMAT(b.dt_DATE_LIVRAISON, '%d/%m/%Y') FROM t_bon_livraison b"
                + " JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                + " WHERE b.str_STATUT = 'is_Closed'"
                + (t == null ? "" : " AND (LOCATE(?1, b.str_REF_LIVRAISON) > 0 OR LOCATE(?1, g.str_LIBELLE) > 0)")
                + " ORDER BY b.dt_UPDATED DESC LIMIT 30");
        if (t != null) {
            q.setParameter(1, t);
        }
        JSONArray a = new JSONArray();
        for (Object[] l : (List<Object[]>) q.getResultList()) {
            a.put(new JSONObject().put("id", l[0]).put("ref", l[1] == null ? "" : l[1])
                    .put("grossiste", l[2] == null ? "" : l[2]).put("date", l[3] == null ? "" : l[3]));
        }
        return new JSONObject().put("success", true).put("data", a);
    }

    private JSONObject entete(TRetourFournisseur r, List<TRetourFournisseurDetail> details, TUser user,
            boolean valideur) {
        String id = r.getLgRETOURFRSID();
        Object[] s = suivi(id);
        boolean sansSortie = ManquantsReceptionService.sansSortieStock(em, id);
        boolean complet = r.getLgBONLIVRAISONID() != null
                && details.stream().allMatch(d -> d.getBonLivraisonDetail() != null);
        JSONObject infos = retourAttente.infos(Collections.singletonList(id)).getOrDefault(id, new JSONObject());
        JSONArray lignes = new JSONArray();
        for (TRetourFournisseurDetail d : details) {
            lignes.put(new JSONObject().put("detailId", d.getLgRETOURFRSDETAIL())
                    .put("ligneBlId",
                            d.getBonLivraisonDetail() == null ? JSONObject.NULL
                                    : d.getBonLivraisonDetail().getLgBONLIVRAISONDETAIL())
                    .put("cip", StringUtils.defaultString(d.getLgFAMILLEID().getIntCIP()))
                    .put("nom", StringUtils.defaultString(d.getLgFAMILLEID().getStrNAME()))
                    .put("quantite", nz(d.getIntNUMBERRETURN())).put("reserve", d.getIntQTERESERVE())
                    .put("paf", nz(d.getIntPAF()))
                    .put("motif", d.getLgMOTIFRETOUR() == null ? "" : d.getLgMOTIFRETOUR().getLgMOTIFRETOUR())
                    .put("lotId", StringUtils.defaultString(d.getLgLOTID()))
                    .put("numLot", StringUtils.defaultString(d.getNumLot())));
        }
        return new JSONObject().put("id", id).put("ref", StringUtils.defaultString(r.getStrREFRETOURFRS()))
                .put("statut", r.getStrSTATUT()).put("etat", RetourEtats.libelle(r.getStrSTATUT()))
                .put("commentaire", StringUtils.defaultString(r.getStrCOMMENTAIRE()))
                .put("reponse", StringUtils.defaultString(r.getStrREPONSEFRS())).put("sansSortieStock", sansSortie)
                .put("pharmaMl", s[1] == null ? "" : s[1].toString()).put("lignes", lignes)
                .put("version", version(em, r, details))
                .put("modifiable",
                        complet && !sansSortie && RetourEtats.peutModifierLignes(r.getStrSTATUT())
                                && corrigeable(r, s, user, valideur))
                .put("lignesFigees", partiAuGrossiste(s))
                .put("retirable",
                        RetourEtats.saisieRetirable(r.getStrSTATUT(), s[2] != null, s[1] == null ? "" : s[1].toString(),
                                sansSortie))
                .put("peutCorriger",
                        RetourEtats.peutCorriger(user.getLgUSERID(),
                                r.getLgUSERID() == null ? null : r.getLgUSERID().getLgUSERID(),
                                s[0] == null ? null : s[0].toString(), valideur))
                .put("motifRefus", infos.optString("motifRefus")).put("refusPar", infos.optString("refusPar"))
                .put("refusLe", infos.optString("refusLe"));
    }

    /** Produits recus sur ce BL : recu, deja retourne ailleurs, rayon, reserve, lots recus. */
    @SuppressWarnings("unchecked")
    private JSONArray produits(TBonLivraison bl, String retourId, String empl) {
        String blId = bl.getLgBONLIVRAISONID();
        Map<String, JSONArray> lots = new HashMap<>();
        for (Object[] l : (List<Object[]>) em.createNativeQuery("SELECT t.lg_FAMILLE_ID, t.lg_LOT_ID, t.int_NUM_LOT,"
                + " DATE_FORMAT(t.dt_PEREMPTION, '%d/%m/%Y'), COALESCE(t.current_stock, t.int_NUMBER, 0) FROM t_lot t"
                + " WHERE t.str_REF_LIVRAISON = ?1 AND COALESCE(t.int_NUM_LOT, '') <> ''"
                + " AND (t.str_STATUT IS NULL OR t.str_STATUT <> ?2) AND (t.lg_GROSSISTE_ID IS NULL OR t.lg_GROSSISTE_ID = ?3)"
                + " ORDER BY t.dt_PEREMPTION, t.int_NUM_LOT").setParameter(1, bl.getStrREFLIVRAISON())
                .setParameter(2, LotsBonLivraison.HORS_SERVICE).setParameter(3, grossisteId(bl)).getResultList()) {
            lots.computeIfAbsent(String.valueOf(l[0]), k -> new JSONArray()).put(new JSONObject().put("id", l[1])
                    .put("numero", l[2]).put("peremption", l[3] == null ? "" : l[3]).put("stock", nombre(l[4])));
        }
        JSONArray a = new JSONArray();
        for (Object[] p : (List<Object[]>) em.createNativeQuery("SELECT d.lg_BON_LIVRAISON_DETAIL, f.lg_FAMILLE_ID,"
                + " f.int_CIP, f.str_NAME, COALESCE(f.int_EAN13, ''), COALESCE(d.int_QTE_RECUE, 0), COALESCE(d.int_PAF, 0),"
                + " COALESCE((SELECT s.int_NUMBER_AVAILABLE FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                + "   AND s.lg_EMPLACEMENT_ID = ?2 AND s.str_STATUT = 'enable' LIMIT 1), 0),"
                + " COALESCE((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                + "   AND t.lg_EMPLACEMENT_ID = ?2 AND t.lg_TYPE_STOCK_ID = '2' LIMIT 1), 0),"
                + " COALESCE((SELECT SUM(x.int_NUMBER_RETURN) FROM t_retour_fournisseur_detail x"
                + "   JOIN t_retour_fournisseur r ON r.lg_RETOUR_FRS_ID = x.lg_RETOUR_FRS_ID"
                + "   WHERE x.bonLivraisonDetail_id = d.lg_BON_LIVRAISON_DETAIL AND r.lg_RETOUR_FRS_ID <> ?3"
                + "   AND r.str_STATUT IN (?4, ?5) AND r.bool_SANS_SORTIE_STOCK = 0), 0)"
                + " FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                + " WHERE d.lg_BON_LIVRAISON_ID = ?1 ORDER BY f.str_NAME, d.lg_BON_LIVRAISON_DETAIL")
                .setParameter(1, blId).setParameter(2, empl).setParameter(3, retourId)
                .setParameter(4, RetourEtats.VALIDE).setParameter(5, RetourEtats.EN_ATTENTE).getResultList()) {
            int recue = nombre(p[5]), rayon = nombre(p[7]), reserve = nombre(p[8]), deja = nombre(p[9]);
            a.put(new JSONObject().put("ligneBlId", p[0]).put("produitId", p[1]).put("cip", p[2] == null ? "" : p[2])
                    .put("nom", p[3] == null ? "" : p[3]).put("ean", p[4]).put("recue", recue).put("paf", nombre(p[6]))
                    .put("rayon", rayon).put("reserve", reserve).put("deja", deja)
                    .put("maximum", RepartitionRetour.maximum(recue, deja, rayon, reserve))
                    .put("lots", lots.getOrDefault(String.valueOf(p[1]), new JSONArray())));
        }
        return a;
    }

    /** Motifs actifs, plus ceux deja portes par les lignes ; destination PharmaML de chacun, comme l'ancien ecran. */
    @SuppressWarnings("unchecked")
    private JSONArray motifs(List<TRetourFournisseurDetail> details) {
        Set<String> portes = new HashSet<>();
        details.stream().map(TRetourFournisseurDetail::getLgMOTIFRETOUR).filter(Objects::nonNull)
                .forEach(x -> portes.add(x.getLgMOTIFRETOUR()));
        JSONArray a = new JSONArray();
        for (Object[] l : (List<Object[]>) em
                .createNativeQuery("SELECT lg_MOTIF_RETOUR, COALESCE(str_LIBELLE, ''), str_STATUT, str_PML_TYPE,"
                        + " COALESCE(str_PML_CODE, '') FROM t_motif_retour ORDER BY str_LIBELLE")
                .getResultList()) {
            boolean propose = "enable".equals(l[2]) && !"".equals(l[1]);
            if (propose || portes.contains(String.valueOf(l[0]))) {
                a.put(new JSONObject().put("id", l[0]).put("libelle", l[1])
                        .put("pmlType", StringUtils.defaultIfBlank((String) l[3], "AUCUN")).put("pmlCode", l[4]));
            }
        }
        return a;
    }

    /**
     * Cree ou met a jour un retour avec toutes ses lignes. Corps : {id?, version?, blId, commentaire, reponse,
     * lignes:[{detailId?, ligneBlId, quantite, reserve, motif, lotId?}]}. Une ligne refusee : rien n'est enregistre.
     */
    public JSONObject enregistrer(JSONObject c, TUser user, boolean valideur) {
        JSONArray lignes = c.optJSONArray("lignes");
        if (lignes == null || lignes.length() == 0) {
            throw new RefusMetier("Aucun produit à retourner.");
        }
        String id = StringUtils.trimToNull(c.optString("id", null));
        TRetourFournisseur r;
        Map<String, TRetourFournisseurDetail> existantes = new LinkedHashMap<>();
        if (id == null) {
            r = nouveau(bonClos(c.optString("blId", null)), user);
        } else {
            /*
             * meme ordre de verrous que la validation : lignes de BL, puis retour ; toutes les lignes du BL, car un
             * produit ajoute a un retour en attente engage une ligne que le retour ne portait pas encore
             */
            String blId = StringUtils.trimToEmpty(c.optString("blId", ""));
            em.createNativeQuery("SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail"
                    + " WHERE lg_BON_LIVRAISON_ID = ?1 ORDER BY lg_BON_LIVRAISON_DETAIL FOR UPDATE")
                    .setParameter(1, blId).getResultList();
            r = em.find(TRetourFournisseur.class, id, LockModeType.PESSIMISTIC_WRITE);
            if (r == null) {
                throw new RefusMetier("Retour introuvable : actualisez la liste.");
            }
            if (r.getLgBONLIVRAISONID() == null || !blId.equals(r.getLgBONLIVRAISONID().getLgBONLIVRAISONID())) {
                throw new RefusMetier("Ce retour porte sur un autre BL : fermez-le puis rouvrez-le.");
            }
            if (!RetourEtats.peutModifierLignes(r.getStrSTATUT())
                    || ManquantsReceptionService.sansSortieStock(em, id)) {
                throw new RefusMetier("Les lignes de ce retour (" + RetourEtats.libelle(r.getStrSTATUT()).toLowerCase()
                        + ") ne se modifient pas ; rien n'a été modifié.");
            }
            Object[] s = suivi(id);
            if (!corrigeable(r, s, user, valideur)) {
                throw new RefusMetier("Ce retour refusé se corrige par son auteur ou par un valideur.");
            }
            List<TRetourFournisseurDetail> l = details(em, id);
            if (!version(em, r, l).equals(c.optString("version"))) {
                throw new RefusMetier("Ce retour a été modifié sur un autre poste : fermez-le puis rouvrez-le.");
            }
            l.forEach(d -> existantes.put(d.getLgRETOURFRSDETAIL(), d));
            if (partiAuGrossiste(s) && !memesLignes(lignes, existantes.keySet())) {
                throw new RefusMetier("Ce retour est parti au grossiste par PharmaML : aucun produit ne s'ajoute"
                        + " ni ne se retire. Faites un autre retour.");
            }
        }
        r.setStrCOMMENTAIRE(StringUtils.left(c.optString("commentaire", ""), COMMENTAIRE_MAX));
        r.setStrREPONSEFRS(c.optString("reponse", ""));
        r.setDtUPDATED(new Date());
        appliquer(r, lignes, existantes);
        em.flush();
        return lire(r.getLgRETOURFRSID(), null, user, valideur);
    }

    private void appliquer(TRetourFournisseur r, JSONArray lignes, Map<String, TRetourFournisseurDetail> existantes) {
        String empl = r.getLgUSERID().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        Set<String> cles = new HashSet<>();
        Map<TBonLivraisonDetail, Integer> parLigneBl = new LinkedHashMap<>();
        Map<String, int[]> parProduit = new LinkedHashMap<>();
        Map<String, String> noms = new HashMap<>();
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject l = lignes.getJSONObject(i);
            TBonLivraisonDetail recu = StringUtils.isBlank(l.optString("ligneBlId", null)) ? null
                    : em.find(TBonLivraisonDetail.class, l.getString("ligneBlId"));
            if (recu == null || !r.getLgBONLIVRAISONID().equals(recu.getLgBONLIVRAISONID())) {
                throw new RefusMetier("Ligne " + (i + 1) + " : ce produit n'est pas sur le BL n° "
                        + r.getLgBONLIVRAISONID().getStrREFLIVRAISON() + ".");
            }
            String nom = StringUtils.defaultString(recu.getLgFAMILLEID().getStrNAME());
            String produitId = recu.getLgFAMILLEID().getLgFAMILLEID();
            int quantite = l.optInt("quantite", 0), reserve = l.optInt("reserve", l.has("reserve") ? -1 : 0);
            if (quantite <= 0) {
                throw new RefusMetier(nom + " : quantité à retourner manquante.");
            }
            if (quantite > QUANTITE_MAX) {
                /* les totaux se font en entiers : une quantite demesuree les rendrait negatifs */
                throw new RefusMetier(nom + " : quantité à retourner trop grande.");
            }
            if (reserve < 0 || reserve > quantite) {
                throw new RefusMetier(nom + " : la part de la réserve va de 0 à " + quantite + ".");
            }
            TRetourFournisseurDetail d = existantes.remove(l.optString("detailId", ""));
            if (d != null && !recu.equals(d.getBonLivraisonDetail())) {
                throw new RefusMetier(nom + " : ligne de retour inconnue ; fermez le retour puis rouvrez-le.");
            }
            TMotifRetour motif = motif(l.optString("motif", ""), d, nom);
            String lotId = StringUtils.trimToEmpty(l.optString("lotId", ""));
            if (!cles.add(recu.getLgBONLIVRAISONDETAIL() + '|' + motif.getLgMOTIFRETOUR() + '|' + lotId)) {
                throw new RefusMetier(nom + " : deux lignes ont le même motif et le même lot ; réunissez-les.");
            }
            boolean creation = d == null;
            if (creation) {
                d = nouvelleLigne(r, recu);
            }
            d.setIntNUMBERRETURN(quantite);
            d.setIntQTERESERVE(reserve);
            d.setLgMOTIFRETOUR(motif);
            appliquerLot(d, lotId, recu, nom);
            d.setDtUPDATED(new Date());
            if (creation) {
                em.persist(d);
            }
            parLigneBl.merge(recu, quantite, Integer::sum);
            int[] t = parProduit.computeIfAbsent(produitId, k -> new int[2]);
            t[0] += quantite - reserve;
            t[1] += reserve;
            noms.put(produitId, nom);
        }
        existantes.values().forEach(em::remove);
        parLigneBl.forEach((recu, quantite) -> controlerPlafond(recu, r.getLgRETOURFRSID(), quantite));
        parProduit.forEach((produitId, t) -> {
            String manque = RepartitionRetour.manque(t[0], t[1],
                    stock("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1"
                            + " AND lg_EMPLACEMENT_ID = ?2 AND str_STATUT = 'enable' LIMIT 1", produitId, empl),
                    t[1] == 0 ? 0
                            : stock("SELECT int_NUMBER FROM t_type_stock_famille WHERE lg_FAMILLE_ID = ?1"
                                    + " AND lg_EMPLACEMENT_ID = ?2 AND lg_TYPE_STOCK_ID = '2' LIMIT 1", produitId,
                                    empl));
            if (manque != null) {
                throw new RefusMetier(noms.get(produitId) + " : " + manque + ".");
            }
        });
    }

    private void controlerPlafond(TBonLivraisonDetail recu, String retourId, int quantite) {
        String nom = StringUtils.defaultString(recu.getLgFAMILLEID().getStrNAME()) + " : ";
        int deja = RetourEtats.ailleurs(em, recu.getLgBONLIVRAISONDETAIL(), retourId);
        int recue = nz(recu.getIntQTERECUE());
        /* le controle commun ne joue que si d'autres retours existent : ici, la quantite recue plafonne toujours */
        if (quantite > recue || RetourEtats.depasse(quantite, deja, recue)) {
            throw new RefusMetier(nom + RetourEtats.messagePlafond(quantite, recue, deja));
        }
        String nonFacturees = LivreNonFactureService.refusRetour(em, recu.getLgBONLIVRAISONDETAIL(), recue, quantite,
                deja);
        if (nonFacturees != null) {
            throw new RefusMetier(nom + nonFacturees);
        }
    }

    private TMotifRetour motif(String motifId, TRetourFournisseurDetail d, String nom) {
        TMotifRetour m = StringUtils.isBlank(motifId) ? null : em.find(TMotifRetour.class, motifId.trim());
        boolean garde = m != null && d != null && m.equals(d.getLgMOTIFRETOUR());
        if (m == null || (!"enable".equals(m.getStrSTATUT()) && !garde)) {
            throw new RefusMetier(nom + " : choisissez un motif.");
        }
        return m;
    }

    /**
     * Le lot doit avoir ete recu sur ce BL pour ce produit ; vide : les lots du BL sortent selon la regle habituelle.
     */
    @SuppressWarnings("unchecked")
    private void appliquerLot(TRetourFournisseurDetail d, String lotId, TBonLivraisonDetail recu, String nom) {
        if (lotId.isEmpty()) {
            d.setLgLOTID(null);
            d.setNumLot(null);
            return;
        }
        if (lotId.equals(d.getLgLOTID())) {
            return;
        }
        List<Object> l = em
                .createNativeQuery("SELECT int_NUM_LOT FROM t_lot WHERE lg_LOT_ID = ?1 AND lg_FAMILLE_ID = ?2"
                        + " AND str_REF_LIVRAISON = ?3 AND (lg_GROSSISTE_ID IS NULL OR lg_GROSSISTE_ID = ?4)")
                .setParameter(1, lotId).setParameter(2, recu.getLgFAMILLEID().getLgFAMILLEID())
                .setParameter(3, recu.getLgBONLIVRAISONID().getStrREFLIVRAISON())
                .setParameter(4, grossisteId(recu.getLgBONLIVRAISONID())).getResultList();
        if (l.isEmpty()) {
            throw new RefusMetier(nom + " : ce lot n'a pas été reçu sur ce BL.");
        }
        d.setLgLOTID(lotId);
        d.setNumLot(l.get(0) == null ? null : String.valueOf(l.get(0)));
    }

    private TRetourFournisseurDetail nouvelleLigne(TRetourFournisseur r, TBonLivraisonDetail recu) {
        TRetourFournisseurDetail d = new TRetourFournisseurDetail(UUID.randomUUID().toString());
        d.setLgRETOURFRSID(r);
        d.setBonLivraisonDetail(recu);
        d.setLgFAMILLEID(recu.getLgFAMILLEID());
        d.setIntPAF(recu.getIntPAF());
        d.setIntNUMBERANSWER(0);
        d.setStrSTATUT(DateConverter.STATUT_PROCESS);
        d.setIntSTOCK(stock(
                "SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1"
                        + " AND lg_EMPLACEMENT_ID = ?2 AND str_STATUT = 'enable' LIMIT 1",
                recu.getLgFAMILLEID().getLgFAMILLEID(), r.getLgUSERID().getLgEMPLACEMENTID().getLgEMPLACEMENTID()));
        d.setDtCREATED(new Date());
        return d;
    }

    private TRetourFournisseur nouveau(TBonLivraison bl, TUser user) {
        TRetourFournisseur r = new TRetourFournisseur(UUID.randomUUID().toString());
        r.setDtCREATED(new Date());
        r.setDtDATE(r.getDtCREATED());
        r.setLgUSERID(user);
        r.setDlAMOUNT(0.0);
        r.setStrREFRETOURFRS(DateConverter.getShortId(8));
        r.setLgBONLIVRAISONID(bl);
        r.setLgGROSSISTEID(bl.getLgORDERID().getLgGROSSISTEID());
        r.setStrSTATUT(DateConverter.STATUT_PROCESS);
        em.persist(r);
        return r;
    }

    private TBonLivraison bonClos(String blId) {
        TBonLivraison bl = StringUtils.isBlank(blId) ? null : em.find(TBonLivraison.class, blId.trim());
        if (bl == null) {
            throw new RefusMetier("BL introuvable : choisissez-le dans la liste.");
        }
        if (!"is_Closed".equals(bl.getStrSTATUT())) {
            throw new RefusMetier("Ce BL n'est pas encore entré en stock : aucun retour possible.");
        }
        if (bl.getLgORDERID() == null || bl.getLgORDERID().getLgGROSSISTEID() == null) {
            throw new RefusMetier("La commande de ce BL n'existe plus : aucun retour possible.");
        }
        return bl;
    }

    /** Auteur de la mise en attente, etat de l'envoi PharmaML, date de la mise en attente. */
    private Object[] suivi(String retourId) {
        return (Object[]) em
                .createNativeQuery("SELECT lg_USER_ATTENTE, str_PML_STATUT, dt_ATTENTE FROM t_retour_fournisseur"
                        + " WHERE lg_RETOUR_FRS_ID = ?1")
                .setParameter(1, retourId).getSingleResult();
    }

    /** Un retour refuse ne se corrige que par son auteur, celui qui l'a mis en attente, ou un valideur. */
    private static boolean corrigeable(TRetourFournisseur r, Object[] suivi, TUser user, boolean valideur) {
        return !RetourEtats.REFUSE.equals(r.getStrSTATUT()) || RetourEtats.peutCorriger(user.getLgUSERID(),
                r.getLgUSERID() == null ? null : r.getLgUSERID().getLgUSERID(),
                suivi[0] == null ? null : suivi[0].toString(), valideur);
    }

    /**
     * Le grossiste a la demande (reponse attendue ou recue) et elle ne se renvoie pas : une ligne retiree puis reprise
     * perdrait la quantite qu'il a acceptee, une ligne ajoutee ne lui serait jamais demandee.
     */
    private static boolean partiAuGrossiste(Object[] suivi) {
        String s = suivi[1] == null ? "" : suivi[1].toString();
        return RetourPharmaMl.EN_ATTENTE.equals(s) || RetourPharmaMl.REPONDU.equals(s);
    }

    private static boolean memesLignes(JSONArray lignes, Set<String> existantes) {
        Set<String> recues = new HashSet<>();
        for (int i = 0; i < lignes.length(); i++) {
            recues.add(lignes.getJSONObject(i).optString("detailId", ""));
        }
        return recues.equals(existantes) && lignes.length() == existantes.size();
    }

    /** Empreinte du retour tel qu'il est en base (validation : ce qui sort est ce que l'ecran a montre). */
    public static String version(EntityManager em, TRetourFournisseur r) {
        return version(em, r, details(em, r.getLgRETOURFRSID()));
    }

    private static List<TRetourFournisseurDetail> details(EntityManager em, String retourId) {
        return em
                .createQuery("SELECT d FROM TRetourFournisseurDetail d WHERE d.lgRETOURFRSID.lgRETOURFRSID = ?1"
                        + " ORDER BY d.dtCREATED, d.lgRETOURFRSDETAIL", TRetourFournisseurDetail.class)
                .setParameter(1, retourId).getResultList();
    }

    /** Empreinte de l'etat et des lignes : deux postes sur le meme retour ne s'ecrasent pas. */
    private static String version(EntityManager em, TRetourFournisseur r, List<TRetourFournisseurDetail> details) {
        StringBuilder s = new StringBuilder(String.valueOf(r.getStrSTATUT())).append('|')
                .append(StringUtils.defaultString(r.getStrCOMMENTAIRE())).append('|')
                .append(StringUtils.defaultString(r.getStrREPONSEFRS()));
        /* quantites acceptees par le grossiste : elles changent ce qui sort du stock */
        s.append('|').append(new java.util.TreeMap<>(RetourPharmaMl.quantitesAcceptees(em, r.getLgRETOURFRSID())));
        details.stream().sorted(java.util.Comparator.comparing(TRetourFournisseurDetail::getLgRETOURFRSDETAIL))
                .forEach(d -> s.append('|').append(d.getLgRETOURFRSDETAIL()).append(':').append(d.getIntNUMBERRETURN())
                        .append(':').append(d.getIntQTERESERVE()).append(':')
                        .append(d.getLgMOTIFRETOUR() == null ? "" : d.getLgMOTIFRETOUR().getLgMOTIFRETOUR()).append(':')
                        .append(StringUtils.defaultString(d.getLgLOTID())));
        return Integer.toHexString(s.toString().hashCode());
    }

    private static String grossisteId(TBonLivraison bl) {
        return bl.getLgORDERID() == null || bl.getLgORDERID().getLgGROSSISTEID() == null ? ""
                : bl.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID();
    }

    private int stock(String sql, String produitId, String empl) {
        List<?> l = em.createNativeQuery(sql).setParameter(1, produitId).setParameter(2, empl).getResultList();
        return l.isEmpty() ? 0 : nombre(l.get(0));
    }

    private static int nz(Integer i) {
        return i == null ? 0 : i;
    }

    private static int nombre(Object o) {
        return o instanceof Number ? ((Number) o).intValue() : 0;
    }
}
