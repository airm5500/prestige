package rest.service.impl;

import commonTasks.dto.ArticleDTO;
import commonTasks.dto.ClientDTO;
import commonTasks.dto.LigneFactureVenteDTO;
import commonTasks.dto.LigneListeAvoirDTO;
import commonTasks.dto.SalesStatsParams;
import commonTasks.dto.SumCaisseDTO;
import commonTasks.dto.VenteDTO;
import commonTasks.dto.VenteDetailsDTO;
import commonTasks.dto.VenteTiersPayantsDTO;
import dal.TClient;
import dal.TEmplacement;
import dal.TInventaire;
import dal.TParameters;
import dal.TPreenregistrement;
import dal.TRetourFournisseur;
import dal.TSuggestionOrder;
import dal.TSuggestionReserve;
import dal.TUser;
import enumeration.MargeEnum;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import rest.report.ReportUtil;
import rest.service.ClientService;
import rest.service.DataReporingService;
import rest.service.FicheArticleService;
import rest.service.ListCaisseService;
import rest.service.SalesStatsService;
import commonTasks.dto.CaisseParamsDTO;
import rest.service.v2.dto.VisualisationCaisseDTO;
import util.DateConverter;
import util.FiltreImpression;
import util.FiltreListe;

/**
 * Suite du plan du 27/12, point 2 : nouveaux etats PDF (modeles « _2 » embarques dans le war). Memes lignes, memes
 * filtres et memes totaux que les anciennes editions, qui restent en place ; seule la presentation change. Chaque
 * methode rend l'adresse du PDF, ou null si la piece demandee n'existe pas. Lecture seule.
 */
@Stateless
public class EditionsService {

    private static final DateTimeFormatter JOUR = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter JOUR_HEURE = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private ReportUtil reportUtil;
    @EJB
    private SalesStatsService salesStatsService;
    @EJB
    private FicheArticleService ficheArticleService;
    @EJB
    private DataReporingService dataReporingService;
    @EJB
    private ListCaisseService listCaisseService;
    @EJB
    private ClientService clientService;
    @EJB
    private LibellesFiltres libellesFiltres;

    /* ---------- outils ---------- */

    /** Lignes d'une requete, une table de valeurs par ligne. {@code noms} : « cip prixVente:n », « :n » = nombre. */
    private List<Map<String, Object>> lignes(String sql, String noms, Object... valeurs) {
        Query q = em.createNativeQuery(sql);
        for (int i = 0; i < valeurs.length; i++) {
            q.setParameter(i + 1, valeurs[i]);
        }
        String[] colonnes = noms.trim().split("\\s+");
        List<Map<String, Object>> l = new ArrayList<>();
        for (Object o : q.getResultList()) {
            l.add(ligne(colonnes, (Object[]) o));
        }
        return l;
    }

    static Map<String, Object> ligne(String[] colonnes, Object[] r) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < colonnes.length; i++) {
            boolean nombre = colonnes[i].endsWith(":n");
            String nom = nombre ? colonnes[i].substring(0, colonnes[i].length() - 2) : colonnes[i];
            m.put(nom, r[i] == null ? null : nombre ? (Object) r[i] : String.valueOf(r[i]).trim());
        }
        return m;
    }

    private String editer(Map<String, Object> p, String etat, List<?> lignes, String nomFichier) {
        String url = reportUtil.buildReport(p, etat, lignes, nomFichier);
        return reportUtil.editionEcrite(url) ? url : "";
    }

    private Map<String, Object> entete(TUser user, String titre, String criteres) {
        Map<String, Object> p = reportUtil.officineData(user);
        p.put("P_TITRE", titre);
        p.put("P_CRITERES", StringUtils.defaultString(criteres));
        return p;
    }

    /** Editions qui portent le nom du depot quand la personne connectee n'est pas sur l'emplacement principal. */
    private Map<String, Object> enteteEmplacement(TUser user, String titre, String criteres) {
        Map<String, Object> p = entete(user, titre, criteres);
        TEmplacement e = user.getLgEMPLACEMENTID();
        if (e != null && !"1".equals(e.getLgEMPLACEMENTID())) {
            p.put("P_H_INSTITUTION", StringUtils.defaultString(e.getStrDESCRIPTION()));
            p.put("P_AUTRE_DESC", nom(e.getStrFIRSTNAME(), e.getStrLASTNAME()));
            List<String> a = new ArrayList<>();
            if (StringUtils.isNotBlank(e.getStrLOCALITE())) {
                a.add("Localité : " + e.getStrLOCALITE().trim());
            }
            if (StringUtils.isNotBlank(e.getStrPHONE())) {
                a.add("Tel : " + e.getStrPHONE().trim());
            }
            p.put("P_INSTITUTION_ADRESSE", String.join(" - ", a));
            p.put("P_FOOTER_RC", "");
        }
        return p;
    }

    static String nom(String a, String b) {
        return (StringUtils.defaultString(a) + " " + StringUtils.defaultString(b)).trim();
    }

    static String montant(long v) {
        return DateConverter.amountFormat(v, ' ');
    }

    private static LocalDate date(String v) {
        try {
            return LocalDate.parse(v);
        } catch (RuntimeException e) {
            return LocalDate.now();
        }
    }

    static String periode(LocalDate du, LocalDate au) {
        return "Période du " + du.format(JOUR) + (au.isEqual(du) ? "" : " au " + au.format(JOUR));
    }

    /** « Rayon ... » choisi a l'ecran, sur sa propre ligne sous la periode. */
    private String filtres(String rayon, String famille, String grossiste) {
        String r = libellesFiltres.resume(rayon, famille, grossiste);
        return r.isEmpty() ? "" : "\n" + r.substring(3);
    }

    static String dateTexte(Date d) {
        return d == null ? "-" : new SimpleDateFormat("dd/MM/yyyy HH:mm").format(d);
    }

    private static String utilisateur(TUser u) {
        if (u == null) {
            return "-";
        }
        if ("00".equals(u.getLgUSERID())) {
            return "Système";
        }
        String n = nom(u.getStrFIRSTNAME(), u.getStrLASTNAME());
        return n.isEmpty() ? StringUtils.defaultIfBlank(u.getStrLOGIN(), "-") : n;
    }

    /**
     * Montants par taux de TVA, une ligne par taux ; HT + TVA = TTC sur chaque ligne et au total. La TVA totale est
     * tronquee, comme sur l'ancienne facture : la troncature porte sur le cumul, la somme des lignes reste le total.
     */
    static long poserTva(Map<String, Object> p, Map<Integer, double[]> parTaux) {
        List<String> taux = new ArrayList<>(), ht = new ArrayList<>(), tva = new ArrayList<>(), ttc = new ArrayList<>();
        long totalTva = 0;
        double cumul = 0;
        for (Map.Entry<Integer, double[]> e : new TreeMap<>(parTaux).entrySet()) {
            cumul += e.getValue()[1] - e.getValue()[0];
            long t = Math.round(e.getValue()[1]), h = t - ((long) Math.floor(cumul + 1e-7) - totalTva);
            taux.add(e.getKey() + " %");
            ht.add(montant(h));
            tva.add(montant(t - h));
            ttc.add(montant(t));
            totalTva += t - h;
        }
        p.put("P_TVA_TAUX", String.join("\n", taux));
        p.put("P_TVA_HT", String.join("\n", ht));
        p.put("P_TVA_MONTANT", String.join("\n", tva));
        p.put("P_TVA_TTC", String.join("\n", ttc));
        return totalTva;
    }

    /* ---------- commandes ---------- */

    public String suggestionReappro(TUser user, String id) {
        TSuggestionOrder s = StringUtils.isBlank(id) ? null : em.find(TSuggestionOrder.class, id);
        if (s == null) {
            return null;
        }
        List<Map<String, Object>> l = lignes(
                "SELECT f.int_CIP, f.str_DESCRIPTION, d.int_PRICE_DETAIL, d.int_PAF_DETAIL, s.int_NUMBER_AVAILABLE,"
                        + " f.int_SEUIL_MIN, d.int_NUMBER FROM t_suggestion_order_details d"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                        + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
                        + " WHERE d.lg_SUGGESTION_ORDER_ID = ?1 ORDER BY f.str_DESCRIPTION",
                "cip libelle prixVente:n prixAchat:n stock:n seuil:n quantite:n", id);
        Map<String, Object> p = entete(user, "SUGGESTION DE RÉAPPROVISIONNEMENT", "");
        p.put("P_REFERENCE", StringUtils.defaultString(s.getStrREF()));
        p.put("P_REPARTITEUR", s.getLgGROSSISTEID() == null ? "" : s.getLgGROSSISTEID().getStrLIBELLE());
        return editer(p, "rp_suggestion_reappro_2", l, "suggestion");
    }

    /** Etat de reapprovisionnement d'un bon entre en stock, emplacement par emplacement ou par ordre alphabetique. */
    public String entreeStock(TUser user, String id, boolean alphabetique) {
        dal.TBonLivraison b = StringUtils.isBlank(id) ? null : em.find(dal.TBonLivraison.class, id);
        if (b == null) {
            return null;
        }
        List<Map<String, Object>> l = lignes("SELECT z.str_CODE, z.str_LIBELLEE, f.int_CIP, f.str_DESCRIPTION,"
                + " d.int_QTE_CMDE, d.int_QTE_RECUE - IFNULL(d.int_QTE_UG, 0), IFNULL(d.int_QTE_UG, 0),"
                + " IFNULL(m.qteDebut, d.int_INITSTOCK), IFNULL(m.qteFinale, d.int_INITSTOCK + d.int_QTE_RECUE),"
                + " d.int_PAF, d.int_PRIX_VENTE,"
                + " (d.int_QTE_RECUE - IFNULL(d.int_QTE_UG, 0)) * d.int_PAF, d.dt_UPDATED"
                + " FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                /*
                 * stock avant et apres : ceux du mouvement ; int_INITSTOCK date de la creation du bon, pas de l'entree
                 */
                + " LEFT JOIN hmvtproduit m ON m.pkey = d.lg_BON_LIVRAISON_DETAIL AND m.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                + " AND m.typeMvt = '01'" + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                + " WHERE d.lg_BON_LIVRAISON_ID = ?1 ORDER BY "
                + (alphabetique ? "" : "IFNULL(z.str_CODE, '') = '', z.str_CODE, ") + "f.str_DESCRIPTION, f.int_CIP",
                "emplacement emplacementNom cip designation commande:n recue:n ug:n avant:n apres:n prixAchat:n"
                        + " prixVente:n montant:n entree:n",
                id);
        Map<String, Object> p = enteteEmplacement(user, "ÉTAT DE RÉAPPROVISIONNEMENT", "");
        p.put("P_REFERENCE", StringUtils.defaultString(b.getStrREFLIVRAISON()));
        p.put("P_COMMANDE", b.getLgORDERID() == null ? "" : b.getLgORDERID().getStrREFORDER());
        p.put("P_REPARTITEUR", b.getLgORDERID() == null || b.getLgORDERID().getLgGROSSISTEID() == null ? ""
                : b.getLgORDERID().getLgGROSSISTEID().getStrLIBELLE());
        p.put("P_DATE_BL", b.getDtDATELIVRAISON() == null ? "-"
                : new SimpleDateFormat("dd/MM/yyyy").format(b.getDtDATELIVRAISON()));
        p.put("P_DATE_ENTREE",
                l.isEmpty() || !"is_Closed".equals(b.getStrSTATUT()) ? "Pas encore entré en stock"
                        : dateTexte(l.stream().map(x -> (Date) x.get("entree")).filter(java.util.Objects::nonNull)
                                .max(java.util.Comparator.naturalOrder()).orElse(null)));
        p.put("P_OPERATEUR", utilisateur(b.getLgUSERID()));
        p.put("P_HT", montant(b.getIntMHT() == null ? 0 : b.getIntMHT()));
        p.put("P_TVA", montant(b.getIntTVA() == null ? 0 : b.getIntTVA()));
        p.put("P_TTC", montant(b.getIntHTTC() == null ? 0 : b.getIntHTTC()));
        p.put("P_ALPHABETIQUE", alphabetique);
        return editer(p, "rp_entree_stock_2", l, "bon_livraison");
    }

    /** Etat de stock quand le stock est masque a l'ecran (28/12, point 5) : les memes articles, aucune quantite. */
    public String etatStockMasque(TUser user, String criteres, org.json.JSONArray articles) {
        List<Map<String, Object>> l = new ArrayList<>();
        for (int i = 0; i < articles.length(); i++) {
            org.json.JSONObject o = articles.getJSONObject(i);
            Map<String, Object> m = new java.util.HashMap<>();
            m.put("cip", o.optString("int_CIP", ""));
            m.put("designation", o.optString("str_NAME", ""));
            m.put("grossiste", o.optString("lg_GROSSISTE_ID", ""));
            m.put("emplacement", o.optString("CODEEMPLACEMENT", ""));
            m.put("tva", o.optString("str_CODE_TVA", ""));
            m.put("seuil", o.optInt("int_STOCK_REAPROVISONEMENT", 0));
            m.put("prixAchat", o.optInt("int_NUMBER_ENTREE", 0));
            m.put("prixVente", o.optInt("int_PRICE", 0));
            l.add(m);
        }
        return editer(enteteEmplacement(user, "LISTE DES ARTICLES (STOCK MASQUÉ)", criteres), "rp_etat_stock_masque_2",
                l, "etat_stock_masque");
    }

    public String retourFournisseur(TUser user, String id) {
        TRetourFournisseur r = StringUtils.isBlank(id) ? null : em.find(TRetourFournisseur.class, id);
        if (r == null) {
            return null;
        }
        List<Map<String, Object>> l = lignes(
                "SELECT f.int_CIP, f.str_DESCRIPTION, f.int_PAF, f.int_PRICE, d.int_NUMBER_RETURN,"
                        + " CONCAT(m.str_LIBELLE, IF(d.int_QTE_RESERVE > 0,"
                        + " CONCAT(' (dont ', d.int_QTE_RESERVE, ' de la réserve)'), ''))"
                        + " FROM t_retour_fournisseur_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                        + " JOIN t_motif_retour m ON m.lg_MOTIF_RETOUR = d.lg_MOTIF_RETOUR"
                        + " WHERE d.lg_RETOUR_FRS_ID = ?1 AND d.str_STATUT = 'enable' ORDER BY f.str_DESCRIPTION",
                "cip designation prixAchat:n prixVente:n quantite:n motif", id);
        Map<String, Object> p = entete(user, "RETOUR FOURNISSEUR", StringUtils.isBlank(r.getStrREFRETOURFRS()) ? ""
                : "Retour N° " + r.getStrREFRETOURFRS() + " du " + dateTexte(r.getDtCREATED()));
        p.put("P_REFERENCE", r.getLgBONLIVRAISONID() == null ? "" : r.getLgBONLIVRAISONID().getStrREFLIVRAISON());
        p.put("P_REPARTITEUR", r.getLgGROSSISTEID() == null ? "" : r.getLgGROSSISTEID().getStrLIBELLE());
        return editer(p, "rp_retour_fournisseur_2", l, "retour_fournisseur");
    }

    /** Suggestion de reserve ou de rayon ; {@code compteRendu} : ce qui a ete fait une fois la suggestion traitee. */
    public String suggestionReserve(TUser user, String id, boolean compteRendu) {
        TSuggestionReserve s = StringUtils.isBlank(id) ? null : em.find(TSuggestionReserve.class, id);
        if (s == null) {
            return null;
        }
        boolean versReserve = TSuggestionReserve.CATEGORIE_RESERVE.equals(s.getStrCATEGORIE());
        String titre = compteRendu ? "COMPTE RENDU DE TRAITEMENT"
                : versReserve ? "SUGGESTION RÉAPPRO RÉSERVE" : "SUGGESTION RÉAPPRO RAYON";
        Map<String, Object> p = enteteEmplacement(user, titre, "");
        p.put("P_REF", StringUtils.defaultString(s.getStrREF()));
        p.put("P_SENS", versReserve ? "RAYON vers RÉSERVE (on range le trop-plein du rayon)"
                : "RÉSERVE vers RAYON (on regarnit le rayon)");
        p.put("P_STATUT", StringUtils.defaultString(s.getStrSTATUT()));
        p.put("P_MOTIF", s.getMotif() == null ? "-" : s.getMotif().getLibelle());
        p.put("P_CREATEUR", utilisateur(s.getLgUSERCREATEURID()));
        p.put("P_DATES",
                "Créée le " + dateTexte(s.getDtCREATED()) + "     Traitée le " + dateTexte(s.getDtTRAITEE())
                        + "     Clôturée le " + dateTexte(s.getDtCLOTURE()) + "     Validée par : "
                        + utilisateur(s.getLgUSERCLOTUREID()));
        if (!compteRendu) {
            p.put("P_VISA_MAGASINIER", versReserve ? "Magasinier (entrée réserve)" : "Magasinier (sortie réserve)");
            List<Map<String, Object>> l = lignes(
                    "SELECT f.int_CIP, f.str_NAME, d.str_FORMULE, IFNULL(d.int_STOCK_RAYON, 0), IFNULL(d.int_CIBLE, 0),"
                            + " IFNULL(d.int_DISPONIBLE, 0), IFNULL(d.int_QTE_PROPOSEE, 0),"
                            + " COALESCE(d.int_QTE_RETENUE, d.int_QTE_PROPOSEE, 0) FROM t_suggestion_reserve_detail d"
                            + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                            + " WHERE d.lg_SUGGESTION_RESERVE_ID = ?1 ORDER BY f.str_NAME",
                    "cip libelle formule stockRayon:n cible:n disponible:n proposee:n retenue:n", id);
            return editer(p, "rp_suggestion_reserve_2", l,
                    versReserve ? "suggestion_reappro_reserve" : "suggestion_reappro_rayon");
        }
        p.put("P_VISA_MAGASINIER", "Magasinier");
        p.put("P_CONTROLE",
                s.getDtCONTROLE() == null ? "non contrôlée"
                        : "le " + dateTexte(s.getDtCONTROLE()) + " par " + utilisateur(s.getLgUSERCONTROLEID())
                                + (StringUtils.isBlank(s.getStrOBSERVATIONCONTROLE()) ? ""
                                        : "  -  " + s.getStrOBSERVATIONCONTROLE().trim()));
        String geo = "COALESCE(TRIM(f.str_CODE_GEO_ARTICLE_RESERVE), '')";
        List<Map<String, Object>> l = lignes("SELECT f.int_CIP, f.str_NAME, " + geo
                + ", IFNULL(d.int_QTE_PROPOSEE, 0), IFNULL(d.int_QTE_RETENUE, 0), IFNULL(d.int_QTE_DEPLACEE, 0),"
                + " CASE WHEN d.str_ETAT = 'ECHEC' AND d.str_CODE_ECHEC = 'RIEN_A_ENVOYER' THEN 'Sans objet'"
                + " WHEN d.str_ETAT = 'TRAITEE' THEN 'Traitée' WHEN d.str_ETAT = 'ECHEC' THEN 'Échec'"
                + " WHEN d.str_ETAT = 'SUPPRIMEE' THEN 'Retirée' WHEN d.str_ETAT = 'MODIFIEE' THEN 'Modifiée'"
                + " ELSE 'Non traitée' END, TRIM(CONCAT(CASE WHEN d.str_CODE_ECHEC = 'RIEN_A_ENVOYER' THEN ''"
                + " ELSE COALESCE(d.str_CODE_ECHEC, '') END, ' ', COALESCE(d.str_MOTIF_LIGNE, '')))"
                + " FROM t_suggestion_reserve_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                + " WHERE d.lg_SUGGESTION_RESERVE_ID = ?1 ORDER BY CASE WHEN " + geo + " = '' THEN 1 ELSE 0 END, " + geo
                + ", f.str_NAME", "cip libelle codeGeo proposee:n retenue:n deplacee:n etat motif", id);
        return editer(p, "rp_suggestion_compte_rendu_2", l, "suggestion_compte_rendu");
    }

    /* ---------- ventes ---------- */

    public String factureVente(TUser user, String venteId) {
        TPreenregistrement v = StringUtils.isBlank(venteId) ? null : em.find(TPreenregistrement.class, venteId);
        if (v == null) {
            return null;
        }
        List<Map<String, Object>> lues = lignes(
                "SELECT f.int_CIP, f.str_DESCRIPTION, d.int_QUANTITY, d.int_PRICE_UNITAIR, c.int_VALUE, d.int_PRICE"
                        + " FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                        + " JOIN t_code_tva c ON c.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID"
                        + " WHERE d.lg_PREENREGISTREMENT_ID = ?1 ORDER BY f.str_DESCRIPTION",
                "cip nom qte:n pu:n taux:n ttc:n", venteId);
        List<LigneFactureVenteDTO> l = new ArrayList<>();
        Map<Integer, double[]> parTaux = new TreeMap<>();
        long brut = 0;
        for (Map<String, Object> r : lues) {
            int taux = entier(r, "taux"), ttc = entier(r, "ttc");
            double ht = ttc / (1 + taux / 100d);
            l.add(new LigneFactureVenteDTO((String) r.get("cip"), (String) r.get("nom"), entier(r, "qte"),
                    entier(r, "pu"), taux, (int) Math.round(ht), ttc));
            double[] t = parTaux.computeIfAbsent(taux, k -> new double[2]);
            t[0] += ht;
            t[1] += ttc;
            brut += ttc;
        }
        Map<String, Object> p = reportUtil.officineData(user);
        long tva = poserTva(p, parTaux);
        p.put("P_REFERENCE", StringUtils.defaultString(v.getStrREF()));
        p.put("P_DATE", dateTexte(v.getDtCREATED()));
        p.put("P_CLIENT", nom(v.getStrFIRSTNAMECUSTOMER(), v.getStrLASTNAMECUSTOMER()));
        p.put("P_TELEPHONE", StringUtils.defaultString(v.getStrPHONECUSTOME()));
        p.put("P_TOTAL_HT", montant(brut - tva));
        p.put("P_TOTAL_TVA", montant(tva));
        p.put("P_TOTAL_REMISE", montant(nul(v.getIntPRICEREMISE())));
        p.put("P_TOTAL_NET", montant(nul(v.getIntPRICE()) - nul(v.getIntPRICEREMISE())));
        return editer(p, "rp_facture_vente_2", l, "facture_vente");
    }

    private static int nul(Integer v) {
        return v == null ? 0 : v;
    }

    private static int entier(Map<String, Object> r, String cle) {
        return r.get(cle) == null ? 0 : ((Number) r.get(cle)).intValue();
    }

    public String proforma(TUser user, String venteId) {
        TPreenregistrement v = StringUtils.isBlank(venteId) ? null : salesStatsService.findOneById(venteId);
        if (v == null) {
            return null;
        }
        List<VenteDetailsDTO> l = new ArrayList<>(salesStatsService.venteDetailsByVenteId(venteId));
        l.sort(Comparator.comparing(VenteDetailsDTO::getStrNAME, Comparator.nullsLast(Comparator.naturalOrder())));
        Map<String, Object> p = entete(user, "PROFORMA N° " + StringUtils.defaultString(v.getStrREF()), "");
        List<String> taux = new ArrayList<>(), ht = new ArrayList<>(), tva = new ArrayList<>(), ttc = new ArrayList<>();
        long totalHt = 0, totalTva = 0;
        for (Map.Entry<Integer, List<VenteDetailsDTO>> e : new TreeMap<>(
                l.stream().collect(Collectors.groupingBy(VenteDetailsDTO::getValeurTva))).entrySet()) {
            long h = 0, t = 0, c = 0;
            for (VenteDetailsDTO d : e.getValue()) {
                h += d.getMontantHt();
                t += d.getMontantTva();
                c += nul(d.getIntPRICE());
            }
            taux.add(e.getKey() + " %");
            ht.add(montant(h));
            tva.add(montant(t));
            ttc.add(montant(c));
            totalHt += h;
            totalTva += t;
        }
        p.put("P_TVA_TAUX", String.join("\n", taux));
        p.put("P_TVA_HT", String.join("\n", ht));
        p.put("P_TVA_MONTANT", String.join("\n", tva));
        p.put("P_TVA_TTC", String.join("\n", ttc));
        TClient c = v.getClient();
        p.put("P_CLIENT", c == null ? nom(v.getStrFIRSTNAMECUSTOMER(), v.getStrLASTNAMECUSTOMER())
                : (StringUtils.isBlank(c.getStrNUMEROSECURITESOCIAL()) ? "" : c.getStrNUMEROSECURITESOCIAL() + " | ")
                        + nom(c.getStrFIRSTNAME(), c.getStrLASTNAME()));
        int net = nul(v.getIntPRICE()) - nul(v.getIntPRICEREMISE());
        p.put("P_TOTAL_HT", montant(totalHt));
        p.put("P_TOTAL_TVA", montant(totalTva));
        p.put("P_TOTAL_REMISE", montant(nul(v.getIntPRICEREMISE())));
        p.put("P_TOTAL_NET", montant(net));
        p.put("P_LETTRES", DateConverter.convertionChiffeLettres(net) + " (" + montant(net) + " F CFA)");
        p.put("P_BARE_CODE",
                StringUtils.isBlank(v.getStrREFTICKET()) ? null : DateConverter.buildLineBarecode(v.getStrREFTICKET()));
        return editer(p, "rp_proforma_2", l, "proforma");
    }

    public String proformaFacture(TUser user, String venteId) {
        TPreenregistrement piece = StringUtils.isBlank(venteId) ? null : em.find(TPreenregistrement.class, venteId);
        VenteDTO v = piece == null ? null : salesStatsService.findVenteDTOById(venteId);
        if (v == null) {
            return null;
        }
        List<VenteDetailsDTO> l = new ArrayList<>(v.getItems());
        l.sort(Comparator.comparing(VenteDetailsDTO::getStrNAME, Comparator.nullsLast(Comparator.naturalOrder())));
        Map<String, Object> p = entete(user, "PROFORMA N° " + StringUtils.defaultString(v.getStrREF()), "");
        ClientDTO c = v.getClient();
        p.put("P_CLIENT", c == null ? "" : StringUtils.defaultString(c.getFullName()));
        p.put("P_ADRESSE", c == null ? "" : StringUtils.defaultString(c.getStrADRESSE()));
        p.put("P_MATRICULE", c == null ? "" : StringUtils.defaultString(c.getStrNUMEROSECURITESOCIAL()));
        int net = nul(v.getIntPRICE()) - nul(v.getIntPRICEREMISE());
        p.put("P_TOTAL_BRUT", montant(nul(v.getIntPRICE())));
        p.put("P_TOTAL_REMISE", montant(nul(v.getIntPRICEREMISE())));
        p.put("P_TOTAL_TVA", montant(nul(v.getMontantTva())));
        p.put("P_TOTAL_NET", montant(net));
        p.put("P_LETTRES", DateConverter.convertionChiffeLettres(net).toUpperCase() + " (" + montant(net) + " F CFA)");
        return editer(p, "rp_proforma_facture_2", l, "proforma_facture");
    }

    public String avoirs(TUser user, SalesStatsParams params) {
        List<LigneListeAvoirDTO> l = new ArrayList<>();
        Set<String> ventes = new LinkedHashSet<>();
        long total = 0, boites = 0;
        for (VenteDTO v : salesStatsService.listeVentesReport(params)) {
            if (ventes.add(v.getLgPREENREGISTREMENTID())) {
                total += nul(v.getIntPRICE());
            }
            String client = StringUtils.normalizeSpace(StringUtils.defaultString(v.getClientFullName()));
            if (StringUtils.isNotBlank(v.getClientNumero())) {
                client = (client + " - Tél. " + v.getClientNumero()).trim();
            }
            for (VenteDetailsDTO d : v.getItems()) {
                int avoir = d.getIntAVOIR();
                boites += avoir;
                l.add(new LigneListeAvoirDTO(v.getLgPREENREGISTREMENTID(), v.getStrREF(), v.getIntPRICE(),
                        v.getDtUPDATED(), v.getHeure(), v.getStrTYPEVENTE(), v.getUserFullName(),
                        v.getUserVendeurName(), client, d.getIntCIP(), d.getStrNAME(), d.getIntPRICEUNITAIR(),
                        nul(d.getIntQUANTITYSERVED()) - avoir, avoir));
            }
        }
        Map<String, Object> p = entete(user,
                params.isAvoirCloture() ? "LISTE DES AVOIRS CLÔTURÉS" : "LISTE DES AVOIRS EN COURS",
                periode(params.getDtStart(), params.getDtEnd()));
        p.put("P_TOTAL_VENTES", ventes.size() + " vente(s) - " + montant(total) + " F CFA");
        p.put("P_TOTAL_BOITES", montant(boites));
        return editer(p, "rp_liste_avoirs_2", l, params.isAvoirCloture() ? "avoirs_clotures" : "avoirs_encours");
    }

    /** Ventes aux depots, par depot puis par date. */
    public String ventesDepots(TUser user, List<VenteDTO> ventes, String criteres) {
        List<Map<String, Object>> l = new ArrayList<>();
        for (VenteDTO v : ventes) {
            Map<String, Object> m = new HashMap<>();
            m.put("reference", v.getStrREF());
            m.put("date", v.getDtUPDATED());
            m.put("heure", v.getHeure());
            m.put("typeDepot", v.getDesciptiontypedepot());
            m.put("depot", StringUtils.defaultString(v.getStrNAME()));
            m.put("gerant", v.getGerantFullName());
            m.put("vendeur", v.getUserVendeurName());
            m.put("caissier", v.getUserCaissierName());
            m.put("montant", nul(v.getIntPRICE()));
            l.add(m);
        }
        l.sort(Comparator.comparing(m -> (String) m.get("depot")));
        return editer(entete(user, "LISTE DES VENTES AUX DÉPÔTS", criteres), "rp_ventes_depots_2", l, "ventes_depots");
    }

    public String caisse(TUser user, CaisseParamsDTO params) {
        params.setAll(true);
        List<VisualisationCaisseDTO> lus = new ArrayList<>(listCaisseService.fetchAll(params));
        lus.sort(Comparator.comparing(VisualisationCaisseDTO::getDateOperation,
                Comparator.nullsLast(Comparator.naturalOrder())));
        /* operateurs dans l'ordre de leur premiere operation, comme l'ancienne liste */
        Map<String, List<VisualisationCaisseDTO>> parOperateur = new java.util.LinkedHashMap<>();
        lus.forEach(d -> parOperateur.computeIfAbsent(d.getOperateurId(), k -> new ArrayList<>()).add(d));
        List<Map<String, Object>> l = new ArrayList<>();
        parOperateur.values().forEach(operations -> operations.forEach(d -> {
            Map<String, Object> m = new HashMap<>();
            m.put("reference", d.getReference());
            m.put("dateJour", d.getDateOperation() == null ? ""
                    : d.getDateOperation().format(DateTimeFormatter.ofPattern("dd/MM")));
            m.put("heure", d.getTaskHeure());
            m.put("client", d.getClient());
            m.put("operateur", d.getOperateur());
            m.put("operateurId", d.getOperateurId());
            m.put("espece", siNonNul(d.getEspece()));
            m.put("carteBancaire", siNonNul(d.getCarteBancaire()));
            m.put("cheque", siNonNul(d.getCheque()));
            m.put("montantCredit", siNonNul(d.getMontantCredit()));
            m.put("virement", siNonNul(d.getVirement()));
            m.put("mobile", siNonNul(d.getMobile()));
            l.add(m);
        }));
        List<SumCaisseDTO> totaux = listCaisseService.fetchSummary(params);
        Map<String, Object> p = entete(user, "LISTE DES CAISSES",
                "Période du " + LocalDateTime.of(params.getStartDate(), params.getStartHour()).format(JOUR_HEURE)
                        + " au " + LocalDateTime.of(params.getEnd(), params.getStartEnd()).format(JOUR_HEURE));
        p.put("P_MODES", totaux.stream().map(SumCaisseDTO::getModeReglement).collect(Collectors.joining("\n")));
        p.put("P_MONTANTS", totaux.stream().map(t -> montant(t.getAmount())).collect(Collectors.joining("\n")));
        return editer(p, "rp_liste_caisse_2", l, "listecaisses");
    }

    private static Integer siNonNul(int v) {
        return v == 0 ? null : v;
    }

    public String bordereaux(TUser user, String query, String dtStart, String dtEnd, String tiersPayantId,
            String groupeId, String typeTp, boolean parGroupe) {
        List<Map<String, Object>> l = new ArrayList<>();
        for (VenteTiersPayantsDTO d : clientService.ventesTiersPayants(query, dtStart, dtEnd, tiersPayantId, groupeId,
                typeTp, 0, 0, true)) {
            Map<String, Object> m = new HashMap<>();
            m.put("code", d.getCodeTiersPayant());
            m.put("libelle", StringUtils.defaultString(d.getLibelleTiersPayant()));
            m.put("bons", d.getNbreDossier());
            m.put("montant", d.getMontant());
            String libelle = parGroupe ? d.getLibelleGroupe() : d.getTypeTiersPayant();
            m.put("sansGroupe", StringUtils.isBlank(libelle));
            m.put("groupeLibelle", StringUtils.defaultIfBlank(libelle, parGroupe ? "Sans groupe" : "Sans type"));
            m.put("groupeId", String.valueOf(parGroupe ? d.getGroupeId() : d.getTypeTiersPayantId()));
            l.add(m);
        }
        /* sans groupe (ou sans type) en dernier, comme l'ancienne liste */
        l.sort(Comparator.comparing((Map<String, Object> m) -> (Boolean) m.get("sansGroupe"))
                .thenComparing(m -> (String) m.get("groupeLibelle")).thenComparing(m -> (String) m.get("groupeId"))
                .thenComparing(m -> (String) m.get("libelle")));
        return editer(entete(user, "LISTE DES BORDEREAUX", periode(date(dtStart), date(dtEnd))),
                "rp_liste_bordereaux_2", l, parGroupe ? "bordereaux_groupes" : "bordereaux");
    }

    /* ---------- articles ---------- */

    public String invendus(TUser user, int nombreMois, String dtStart, String dtEnd, String codeFamille, String query,
            String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre) {
        List<ArticleDTO> l = new ArrayList<>(dataReporingService.statsArticlesInvendus(dtStart, dtEnd, codeFamille,
                query, user, codeRayon, codeGrossiste, stock, stockFiltre, 0, 0, true, nombreMois));
        l.sort(Comparator.comparing(ArticleDTO::getFilterId, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(ArticleDTO::getLibelle, Comparator.nullsLast(Comparator.naturalOrder())));
        return editer(
                entete(user, "ARTICLES NON VENDUS",
                        periode(date(dtStart), date(dtEnd)) + filtres(codeRayon, codeFamille, codeGrossiste)),
                "rp_articles_invendus_2", l, "articles_invendus");
    }

    public String perimes(TUser user, String query, String dtStart, String dtEnd, String codeFamille, String codeRayon,
            String codeGrossiste, Integer groupe) {
        List<VenteDetailsDTO> l = new ArrayList<>(ficheArticleService.saisiePerimes(query, dtStart, dtEnd, codeFamille,
                codeRayon, codeGrossiste, groupe, 0, 0, true));
        if (groupe != null) {
            l.sort(Comparator
                    .comparing(
                            (VenteDetailsDTO d) -> groupe == 0 ? d.getLibelleFamille()
                                    : groupe == 1 ? d.getLibelleRayon() : d.getLibelleGrossiste(),
                            Comparator.nullsLast(Comparator.naturalOrder()))
                    .thenComparing(VenteDetailsDTO::getDateOperation, Comparator.nullsLast(Comparator.reverseOrder())));
        }
        Map<String, Object> p = entete(user, "PRODUITS PÉRIMÉS",
                periode(date(dtStart), date(dtEnd)) + filtres(codeRayon, codeFamille, codeGrossiste));
        p.put("P_GROUPE", groupe != null);
        p.put("P_LIBELLE_GROUPE",
                groupe == null ? "" : groupe == 0 ? "Famille" : groupe == 1 ? "Rayon" : "Répartiteur");
        return editer(p, "rp_saisie_perimes_2", l, "perimes");
    }

    /** Liste de la fiche article, avec tous les filtres affiches a l'ecran. */
    public String articles(TUser user, String type, String dci, String recherche, String operateur, String valeur,
            String zones, String tva, String titreFiltre) {
        String t = StringUtils.defaultIfBlank(type, "ALL");
        boolean avecDci = StringUtils.isNotBlank(dci);
        List<Object> v = new ArrayList<>();
        v.add(StringUtils.defaultString(recherche) + "%");
        v.add(user.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        StringBuilder sql = new StringBuilder("SELECT a.int_CIP, a.str_DESCRIPTION, a.str_CODE_EMPLACEMENT,"
                + " IFNULL(a.int_PRICE, 0), IFNULL(a.int_PAF, 0), a.str_DESCRIPTION_GROSSISTE, a.int_NUMBER_AVAILABLE,"
                + " a.int_T FROM ")
                        .append(avecDci ? "v_article_recherche_dci" : "v_article_recherche")
                        .append(" a WHERE (a.str_NAME LIKE ?1 OR a.str_DESCRIPTION LIKE ?1 OR a.int_CIP LIKE ?1"
                                + " OR a.int_EAN13 LIKE ?1 OR ")
                        .append(avecDci ? "a.str_CODE LIKE ?1 OR a.str_NAME_DCI LIKE ?1" : "a.str_CODE_ARTICLE LIKE ?1")
                        .append(") AND a.str_STATUT = 'enable' AND a.lg_EMPLACEMENT_ID = ?2");
        if (avecDci) {
            /*
             * l'ancienne edition imprimait tous les articles lies a une DCI ; ici, ceux de la DCI choisie, comme
             * l'ecran
             */
            v.add(dci);
            sql.append(" AND a.lg_FAMILLE_ID IN (SELECT d.lg_FAMILLE_ID FROM t_famille_dci d WHERE d.lg_DCI_ID = ?")
                    .append(v.size()).append(')');
        }
        String titre = "LISTE DES ARTICLES";
        if ("SANSEMPLACEMENT".equalsIgnoreCase(t)) {
            titre = "ARTICLES SANS EMPLACEMENT";
            sql.append(" AND (a.lg_ZONE_GEO_ID IS NULL OR a.str_CODE_EMPLACEMENT = '00')");
        } else if ("RESERVE".equalsIgnoreCase(t)) {
            titre = "LES ARTICLES EN RÉSERVE";
            sql.append(" AND a.lg_FAMILLE_ID IN (SELECT r.lg_FAMILLE_ID FROM t_famille r WHERE r.bool_RESERVE = 1)");
        } else if (!"ALL".equalsIgnoreCase(t) && !"%%".equals(t)) {
            boolean detail = "DECONDITIONNE".equalsIgnoreCase(t);
            titre = detail ? "LES ARTICLES DÉCONDITIONNÉS" : "LES ARTICLES DÉCONDITIONNABLES";
            sql.append(" AND a.bool_DECONDITIONNE_EXIST = 1 AND a.bool_DECONDITIONNE = ").append(detail ? 1 : 0);
        }
        String signe = signe(operateur);
        if (signe != null && StringUtils.isNotBlank(valeur) && valeur.trim().matches("-?\\d{1,9}")) {
            v.add(Integer.valueOf(valeur.trim()));
            sql.append(" AND a.int_NUMBER_AVAILABLE ").append(signe).append(" ?").append(v.size());
        }
        if (StringUtils.isNotBlank(zones) && !"ALL".equalsIgnoreCase(zones)) {
            StringBuilder z = new StringBuilder();
            FiltreListe.ajouter(z, "z.lg_ZONE_GEO_ID", zones, v, 1);
            if (z.length() > 0) {
                sql.append(" AND a.lg_FAMILLE_ID IN (SELECT z.lg_FAMILLE_ID FROM t_famille z WHERE ")
                        .append(z.substring(" AND ".length())).append(')');
            }
        }
        if (StringUtils.isNotBlank(tva) && !"ALL".equalsIgnoreCase(tva)) {
            v.add(tva.trim());
            sql.append(" AND a.lg_FAMILLE_ID IN (SELECT c.lg_FAMILLE_ID FROM t_famille c WHERE c.lg_CODE_TVA_ID = ?")
                    .append(v.size()).append(')');
        }
        sql.append(" GROUP BY a.lg_FAMILLE_ID ORDER BY a.str_DESCRIPTION");
        return editer(
                entete(user, titre, titreFiltre), "rp_fiche_article_2", lignes(sql.toString(),
                        "cip designation emplacement prixVente:n prixAchat:n grossiste stock:n tableau", v.toArray()),
                "fiche_article");
    }

    static String signe(String operateur) {
        switch (StringUtils.defaultString(operateur)) {
        case "LESS":
            return "<";
        case "MORE":
            return ">";
        case "EQUAL":
            return "=";
        case "LESSOREQUAL":
            return "<=";
        case "MOREOREQUAL":
            return ">=";
        default:
            return null;
        }
    }

    /* ---------- fichiers ---------- */

    public String clients(TUser user, String recherche, String typeClientId, String statut) {
        String s = StringUtils.defaultIfBlank(statut, "enable");
        List<Map<String, Object>> l = lignes(
                "SELECT y.str_DESCRIPTION, c.str_CODE_INTERNE, c.str_NUMERO_SECURITE_SOCIAL, c.str_FIRST_NAME,"
                        + " c.str_LAST_NAME FROM t_client c JOIN t_type_client y"
                        + " ON y.lg_TYPE_CLIENT_ID = c.lg_TYPE_CLIENT_ID WHERE (c.str_FIRST_NAME LIKE ?1"
                        + " OR c.str_LAST_NAME LIKE ?1 OR CONCAT(c.str_FIRST_NAME, ' ', c.str_LAST_NAME) LIKE ?1"
                        + " OR c.str_NUMERO_SECURITE_SOCIAL LIKE ?1) AND c.lg_TYPE_CLIENT_ID LIKE ?2"
                        + " AND c.str_STATUT = ?3 ORDER BY y.str_DESCRIPTION, c.str_FIRST_NAME, c.str_LAST_NAME",
                "type code matricule nom prenom", StringUtils.defaultString(recherche) + "%",
                FiltreImpression.motif(typeClientId), s);
        return editer(entete(user, "disable".equals(s) ? "LISTE DES CLIENTS DÉSACTIVÉS" : "LISTE DES CLIENTS",
                rechercheTexte(recherche)), "rp_liste_client_2", l, "liste_client");
    }

    public String tiersPayants(TUser user, String recherche, String tiersPayantId, String typeId, String statut) {
        String s = StringUtils.defaultIfBlank(statut, "enable");
        List<Map<String, Object>> l = lignes("SELECT y.str_LIBELLE_TYPE_TIERS_PAYANT, t.str_CODE_ORGANISME,"
                + " t.str_FULLNAME, t.str_TELEPHONE, m.str_VALUE, (SELECT COUNT(*) FROM t_compte_client_tiers_payant c"
                + " WHERE c.lg_TIERS_PAYANT_ID = t.lg_TIERS_PAYANT_ID) FROM t_tiers_payant t JOIN t_type_tiers_payant y"
                + " ON y.lg_TYPE_TIERS_PAYANT_ID = t.lg_TYPE_TIERS_PAYANT_ID JOIN t_model_facture m"
                + " ON m.lg_MODEL_FACTURE_ID = t.lg_MODEL_FACTURE_ID WHERE t.lg_TIERS_PAYANT_ID LIKE ?2"
                + " AND (t.str_CODE_ORGANISME LIKE ?1 OR t.str_FULLNAME LIKE ?1 OR t.str_NAME LIKE ?1)"
                + " AND t.str_STATUT = ?4 AND t.lg_TYPE_TIERS_PAYANT_ID LIKE ?3"
                + " ORDER BY y.str_LIBELLE_TYPE_TIERS_PAYANT, t.str_FULLNAME",
                "type code nom telephone edition clients:n", StringUtils.defaultString(recherche) + "%",
                FiltreImpression.motif(tiersPayantId), FiltreImpression.motif(typeId), s);
        return editer(
                entete(user, "disable".equals(s) ? "LISTE DES TIERS PAYANTS DÉSACTIVÉS" : "LISTE DES TIERS PAYANTS",
                        rechercheTexte(recherche)),
                "rp_liste_tierspayant_2", l, "liste_tierspayant");
    }

    private static String rechercheTexte(String r) {
        String v = StringUtils.defaultString(r).replace("%", "").trim();
        return v.isEmpty() ? "" : "Recherche : « " + v + " »";
    }

    /* ---------- inventaires ---------- */

    /** Edition demandee a l'ecran de l'inventaire. */
    public enum TypeInventaire {
        COMPTAGE, FINAL, ALERTE
    }

    /**
     * Fiche d'inventaire : liste de comptage, resultat final ou articles alertes, groupes selon le type de l'inventaire
     * (emplacement, famille, grossiste). Sans {@code stock}, le stock machine n'est jamais imprime.
     */
    public String inventaire(TUser user, String id, TypeInventaire edition, boolean stock, int alerte, String zone,
            String famille, String grossiste, String auteur) {
        TInventaire inv = StringUtils.isBlank(id) ? null : em.find(TInventaire.class, id);
        if (inv == null) {
            return null;
        }
        String type = StringUtils.defaultString(inv.getStrTYPE()).toLowerCase();
        boolean reserve = "reserve".equals(type);
        String groupe = "famille".equals(type) ? "a.lg_FAMILLEARTICLE_ID, a.str_CODE_FAMILLE, a.str_LIBELLE"
                : "grossiste".equals(type) ? "g.lg_GROSSISTE_ID, g.str_CODE, g.str_LIBELLE"
                        : "z.lg_ZONE_GEO_ID, z.str_CODE, z.str_LIBELLEE";
        List<Object> v = new ArrayList<>();
        v.add(id);
        v.add(FiltreImpression.motif(zone));
        v.add(FiltreImpression.motif(famille));
        v.add(FiltreImpression.motif(grossiste));
        v.add(StringUtils.isBlank(auteur) ? "%" : auteur);
        String sql = "SELECT f.int_CIP, f.str_DESCRIPTION, g.str_CODE AS codeGrossiste, f.int_T, c.int_VALUE,"
                + " IFNULL(f.int_PRICE, 0), IFNULL(f.int_PAF, 0), IFNULL(t.int_NUMBER_INIT, 0),"
                + " IFNULL(t.int_NUMBER, 0), " + groupe + " FROM t_inventaire_famille t"
                + " JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID"
                + " JOIN t_famillearticle a ON a.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID"
                + " JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                + " JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
                + " LEFT JOIN t_code_tva c ON c.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID"
                + " WHERE t.bool_INVENTAIRE = TRUE AND t.lg_INVENTAIRE_ID = ?1 AND z.lg_ZONE_GEO_ID LIKE ?2"
                + " AND a.lg_FAMILLEARTICLE_ID LIKE ?3 AND g.lg_GROSSISTE_ID LIKE ?4 AND IFNULL(t.str_UPDATED_ID, '') LIKE ?5";
        if (edition == TypeInventaire.ALERTE) {
            v.add(alerte);
            sql += " AND t.int_NUMBER >= ?6";
        }
        String code = groupe.split(", ")[1];
        List<Map<String, Object>> l = lignes(
                sql + " ORDER BY " + code + ", " + groupe.split(", ")[0] + ", f.str_DESCRIPTION",
                "cip libelle grossiste tableau tva:n prixVente:n prixAchat:n initial:n compte:n rubriqueId rubriqueCode rubrique",
                v.toArray());
        boolean resultat = edition != TypeInventaire.COMPTAGE, montrer = stock || edition == TypeInventaire.FINAL;
        for (Map<String, Object> m : l) {
            preparer(m, resultat, montrer, reserve);
        }
        String titre = edition == TypeInventaire.ALERTE ? "LISTE DES ARTICLES ALERTES"
                : edition == TypeInventaire.FINAL ? "INVENTAIRE : RÉSULTAT" : "FICHE D'INVENTAIRE";
        Map<String, Object> p = enteteEmplacement(user, titre + (reserve ? " - RÉSERVE" : ""),
                "Inventaire : " + StringUtils.defaultString(inv.getStrNAME())
                        + (edition == TypeInventaire.ALERTE ? "\nQuantité comptée à partir de " + alerte : ""));
        String init = reserve ? "Stock réserve" : "Stock machine";
        if (resultat) {
            p.put("P_LIB_STOCK", montrer ? init : "");
            p.put("P_LIB_COMPTAGE", "Stock compté");
            p.put("P_LIB_ECART", montrer ? "Écart" : "");
        } else {
            p.put("P_LIB_STOCK", montrer ? init : reserve ? "Stock réserve" : "Stock ord.");
            p.put("P_LIB_COMPTAGE", reserve ? "Stock compté" : "Stock rayon");
            p.put("P_LIB_LIBRE", reserve ? "Contrôle" : "Stock réserve");
        }
        return editer(p, resultat ? "rp_inventaire_resultat_2" : "rp_inventaire_comptage_2", l,
                "fiche_inventaire_" + nomFichier(inv.getStrNAME()) + (edition == TypeInventaire.COMPTAGE
                        ? "liste_comptage" : edition == TypeInventaire.FINAL ? "resultat" : "alertes"));
    }

    /**
     * Valeurs imprimees d'une ligne. Sans droit de voir le stock, le stock machine et l'ecart sont retires de la ligne
     * elle-meme : ils ne sont pas seulement caches.
     */
    static void preparer(Map<String, Object> m, boolean resultat, boolean montrer, boolean reserve) {
        Number initial = (Number) m.get("initial"), compte = (Number) m.get("compte");
        m.put("stock", montrer ? initial : null);
        if (resultat) {
            m.put("ecart", montrer ? (Object) (compte.longValue() - initial.longValue()) : null);
            if (!montrer) {
                m.put("initial", compte);
            }
        } else {
            m.remove("initial");
            m.put("comptage", montrer && reserve ? compte : null);
        }
    }

    static String nomFichier(String libelle) {
        String n = Normalizer.normalize(StringUtils.defaultString(libelle), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").replaceAll("[^A-Za-z0-9]+", "_").replaceAll("^_+|_+$", "");
        n = n.length() > 60 ? n.substring(0, 60) : n;
        return n.isEmpty() ? "" : n + "_";
    }

    static String libelleFiltre(String type) {
        switch (StringUtils.defaultString(type).toUpperCase()) {
        case "MANQUANT":
            return "Articles manquants";
        case "SURPLUS":
            return "Articles surplus";
        case "MANQUANTSURPLUS":
            return "Tous les écarts";
        case "ALERTE":
            return "Articles alertes";
        case "TOUCHE":
            return "Articles inventoriés";
        case "NONTOUCHE":
            return "Articles non inventoriés";
        default:
            return "Tous les articles";
        }
    }

    static String conditionFiltre(String type) {
        String compte = "IFNULL(t.int_NUMBER, 0)", initial = "IFNULL(t.int_NUMBER_INIT, 0)";
        switch (StringUtils.defaultString(type).toUpperCase()) {
        case "":
        case "ALL":
            return "";
        case "MANQUANT":
            return " AND " + compte + " < " + initial;
        case "SURPLUS":
            return " AND " + compte + " > " + initial;
        case "MANQUANTSURPLUS":
            return " AND " + compte + " <> " + initial;
        case "ALERTE":
            return " AND " + compte + " > ?7";
        case "TOUCHE":
            return " AND t.dt_UPDATED IS NOT NULL";
        case "NONTOUCHE":
            return " AND t.dt_UPDATED IS NULL";
        default:
            /* filtre inconnu : l'ancienne edition ne rendait aucune ligne */
            return " AND 1 = 0";
        }
    }

    public String inventaireFiltre(TUser user, String id, String type, String recherche, boolean stock, String zone,
            String famille, String grossiste, String auteur) {
        TInventaire inv = StringUtils.isBlank(id) ? null : em.find(TInventaire.class, id);
        if (inv == null) {
            return null;
        }
        List<Object> v = new ArrayList<>();
        v.add(id);
        v.add(FiltreImpression.motif(zone));
        v.add(FiltreImpression.motif(famille));
        v.add(FiltreImpression.motif(grossiste));
        v.add(StringUtils.isBlank(auteur) ? "%" : auteur);
        v.add("%" + StringUtils.defaultString(recherche) + "%");
        if ("ALERTE".equalsIgnoreCase(type)) {
            TParameters seuil = em.find(TParameters.class, "KEY_MAX_VALUE_INVENTAIRE");
            String lu = seuil == null ? "" : StringUtils.defaultString(seuil.getStrVALUE()).trim();
            v.add(lu.matches("-?\\d{1,9}") ? Integer.valueOf(lu) : Integer.valueOf(0));
        }
        List<Map<String, Object>> l = lignes(
                "SELECT f.int_CIP, f.str_DESCRIPTION, z.str_LIBELLEE, IFNULL(t.int_NUMBER_INIT, 0),"
                        + " IFNULL(t.int_NUMBER, 0), IFNULL(f.int_PAF, 0), IFNULL(f.int_PRICE, 0),"
                        + " CASE WHEN t.dt_UPDATED IS NOT NULL THEN 'Oui' ELSE 'Non' END FROM t_inventaire_famille t"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID"
                        + " JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                        + " WHERE t.lg_INVENTAIRE_ID = ?1 AND t.bool_INVENTAIRE = TRUE AND f.lg_ZONE_GEO_ID LIKE ?2"
                        + " AND IFNULL(f.lg_FAMILLEARTICLE_ID, '') LIKE ?3 AND IFNULL(f.lg_GROSSISTE_ID, '') LIKE ?4"
                        + " AND IFNULL(t.str_UPDATED_ID, '') LIKE ?5 AND (f.str_DESCRIPTION LIKE ?6"
                        + " OR f.int_CIP LIKE ?6 OR IFNULL(f.int_EAN13, '') LIKE ?6)" + conditionFiltre(type)
                        + " ORDER BY z.str_CODE, f.str_DESCRIPTION",
                "cip designation emplacement stockMachine:n comptage:n paf:n prixVente:n touche", v.toArray());
        return editerFiltre(user, inv.getStrNAME(), libelleFiltre(type), l, stock, "fiche_inventaire_filtre");
    }

    /**
     * Liste filtree d'un inventaire, lignes deja lues (cles cip, designation, emplacement, stockMachine, comptage, paf,
     * prixVente, touche). Sans {@code stock}, ni stock machine, ni ecart, ni totaux d'ecart.
     */
    public String editerFiltre(TUser user, String inventaire, String libelle, List<Map<String, Object>> l,
            boolean stock, String fichier) {
        long quantite = 0, achat = 0, vente = 0;
        for (Map<String, Object> m : l) {
            long ecart = (long) entier(m, "comptage") - entier(m, "stockMachine");
            quantite += ecart;
            achat += ecart * entier(m, "paf");
            vente += ecart * entier(m, "prixVente");
            m.put("ecart", stock ? (Object) ecart : null);
            if (!stock) {
                m.put("stockMachine", null);
            }
        }
        Map<String, Object> p = enteteEmplacement(user, "LISTE D'INVENTAIRE",
                "Inventaire : " + StringUtils.defaultString(inventaire) + "\nFiltre : " + libelle);
        p.put("P_LIB_STOCK", stock ? "Stock mach." : "");
        p.put("P_LIB_ECART", stock ? "Écart" : "");
        p.put("P_TOTAL_LIB", "Nombre de lignes"
                + (stock ? "\nÉcart quantité (saisi - initial)\nÉcart au prix d'achat\nÉcart au prix de vente" : ""));
        p.put("P_TOTAL_VAL", montant(l.size())
                + (stock ? "\n" + montant(quantite) + "\n" + montant(achat) + "\n" + montant(vente) : ""));
        return editer(p, "rp_inventaire_filtre_2", l, fichier);
    }
}
